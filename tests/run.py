"""Exercise the shipped single file over HTTP, always on loopback and temporary data."""
import concurrent.futures
import http.client
import json
import runpy
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / "yemu.py"
APP = runpy.run_path(str(RUNTIME))


class RoomTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "room.sqlite"
        self.start()
        self.addCleanup(self.stop)
        self.kp = self.call("create", name="主持人")
        self.a = self.join("甲")
        self.b = self.join("乙")

    def start(self):
        self.rooms = APP["Rooms"](self.db)
        self.server = APP["DiceServer"](0, self.rooms)
        self.worker = threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True)
        self.worker.start()

    def stop(self):
        self.server.shutdown()
        self.worker.join()
        self.server.server_close()
        self.rooms.db.close()

    def request(self, path, payload=None, status=200):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=15)
        try:
            if payload is None:
                connection.request("GET", path)
            else:
                connection.request("POST", path, json.dumps(payload).encode(),
                                   {"Content-Type": "text/plain;charset=utf-8"})
            response = connection.getresponse()
            body = response.read()
            self.assertEqual(response.status, status, body[:120])
            return body
        finally:
            connection.close()

    def call(self, op, user=None, status=200, **fields):
        if user:
            fields.update(code=user["code"], token=user["token"])
        return json.loads(self.request("/api/table", dict(op=op, **fields), status))

    def join(self, name):
        return self.call("join", code=self.kp["code"], name=name)

    # Added room features
    def test_board_and_audio_source(self):
        args=dict(mode='pen',pts=[2,3,50,1000],color='#dd0033',width=3)
        self.call('ink',self.a,**args)
        self.call('ink',self.kp,**args)
        self.call('ink',self.a,mode='undo')
        lines=self.call('poll',self.b)['stage']['ink']
        self.assertEqual([l['by'] for l in lines],[self.kp['me']])
        self.call('ink',self.b,403,mode='clear')
        self.call('ink',self.kp,mode='clear')
        self.call('ink',self.a,409,**args)
        self.call('marker',self.b,rev=0,uid=self.b['me'],x=1,y=500)
        self.call('broadcast',self.b,403,pcm='QUJD')
        self.call('broadcast',self.b)
        self.call('broadcast',self.kp,pcm='QUJD',mic=True)
        self.assertEqual(self.call('voice',self.b,cursor=0)['frames'],[])
        self.assertEqual(self.call('broadcast',self.b,cursor=0)['frames'][0]['pcm'],'QUJD')

    def test_combat(self):
        def turn(mode,rev,user=None,status=200,**kw):
            return self.call('combat',user or self.kp,status,mode=mode,rev=rev,**kw).get('stage',{}).get('fight')
        stats=dict(hp=10,max=10,atk=55,dodge=30,armor=0,die=3)
        turn('add',0,name='NPC',dex=35,**stats)
        turn('add',1,name='调查员',dex=60,owner=self.a['me'],**stats)
        f=turn('start',2)
        self.assertEqual(f['units'][0]['name'],'调查员')
        target=f['units'][1]['id']
        turn('attack',3,self.b,403,target=target,defense='atk')
        turn('attack',3,self.a,target=target,defense='dodge')
        turn('attack',4,self.a,400,target=target,defense='atk')
        self.assertEqual(turn('next',4)['turn'],1)
        self.assertEqual(turn('adjust',5,target=target,damage=5)['units'][1]['state'],'重伤')
        self.assertEqual(turn('adjust',6,target=target,damage=5)['units'][1]['state'],'濒死')
        self.assertEqual(turn('next',7)['round'],2)
        self.assertEqual(turn('end',8)['units'],[])
        self.assertEqual(self.call('history',self.b)['rows'][-1]['kind'],'战斗')

    def test_checks_and_journal(self):
        grade=APP["grade"]
        self.assertEqual([grade(x,60) for x in (1,12,30,60,61,96,100)],
            ['大成功','极难成功','困难成功','成功','失败','失败','大失败'])
        self.assertEqual(grade(96,49),'大失败')
        c=self.call("saveCard",self.a,data=dict(name="林夏",skills=[dict(label="侦查",value=60)]))["cards"][0]
        args=dict(uid=c['uid'],stamp=c['stamp'],group='skills',check='侦查',action='check0001')
        self.call('roll',self.b,403,**args)
        self.call('hiddenRoll',self.a,403,**args)
        r=self.call('roll',self.a,sides=5,**args)['rolls'][0]
        self.assertEqual(r['sides'],100)
        self.assertIn(grade(r['total'],60),r['what'])
        self.call('hiddenRoll',self.kp,**args)
        self.call('chat',self.a,target=self.kp['me'],text='秘密',action='private001')
        self.call('chat',self.b,target='all',text='你好',action='meeting01')
        self.call('note',self.a,403,text='禁止')
        self.call('note',self.kp,text='开门')
        log=self.call('history',self.b)['rows']
        self.assertEqual([r['kind'] for r in log],['公开骰','公聊','剧情'])
        self.assertNotIn('秘密',str(log))

    def test_stage_and_voice(self):
        self.call('stage',self.a,403,kind='map',data='')
        stage=self.call('stage',self.kp,kind='map',data='data:image/jpeg;base64,/9j/')['stage']
        args=dict(x=100,y=500,uid=self.a['me'],rev=stage['map'])
        self.call('marker',self.b,403,**args)
        self.call('marker',self.a,**args)
        self.assertEqual(self.call('poll',self.b)['stage']['pieces'][self.a['me']],[100,500])
        self.call('stage',self.kp,kind='music',data='data:audio/mpeg;base64,SUQz')
        self.call('stage',self.kp,kind='play',play=True)
        self.assertTrue(self.call('poll',self.a)['stage']['playing'])
        self.call('voice',self.b)
        self.call('voice',self.a,pcm='QUJD',mic=True)
        self.assertEqual(self.call('voice',self.b,cursor=0)['frames'][0]['pcm'],'QUJD')
        self.assertEqual(self.call('voice',self.kp)['frames'],[])
        self.call('voice',self.a,off=True)
        self.assertEqual(self.call('voice',self.b,cursor=0)['frames'],[])
        self.call('close',self.kp)
        self.assertEqual(self.rooms.db.execute('SELECT count(*) FROM media').fetchone()[0],0)
        self.assertFalse(self.rooms.audio)

    def test_single_file(self):
        isolated = self.db.parent / "standalone"
        isolated.mkdir()
        (isolated / "yemu.py").write_bytes(RUNTIME.read_bytes())
        subprocess.run([sys.executable, "-I", "-B", "yemu.py", "--check"], cwd=isolated, check=True)
        for path in ["/", "/app.js", "/app.css", "/dice.webp", "/favicon.svg"]:
            self.assertTrue(self.request(path))
        self.assertEqual(set(json.loads(self.request("/api/instance"))), {"instance"})
        self.request("/data/rooms.sqlite", status=404)
        self.request("/yemu.py", status=404)

    def test_chat_scope(self):
        def chat(user, target, text, status=200):
            return self.call("chat", user, status, target=target, text=text, action="send-test1")

        chat(self.a, self.b["me"], "玩家不能互发私信", 403)
        chat(self.a, None, "缺少收件人", 403)
        chat(self.a, "all", " " , 400)
        chat(self.a, "all", "x" * 501, 400)
        chat(self.b, "all", "公聊")
        chat(self.b, "all", "公聊")
        chat(self.kp, self.a["me"], "私聊甲")
        chat(self.a, self.kp["me"], "回复主持人")
        other = self.call("poll", self.b)
        self.assertEqual(set(other["threads"]), {"all"})
        self.assertEqual(len(other["threads"]["all"]), 1)
        for user in (self.kp, self.a):
            view = self.call("poll", user)
            self.assertEqual([x["text"] for x in view["threads"][self.a["me"]]], ["私聊甲", "回复主持人"])
            self.assertNotIn("threads", self.call("poll", user, chatRev=view["chatRev"]))
        self.stop()
        self.start()
        self.assertIn("私聊甲", str(self.call("poll", self.kp)))
        self.call("leave", self.a)
        self.assertNotIn("私聊甲", str(self.join("甲")))
        self.assertNotIn(self.a["me"], self.call("poll", self.kp)["threads"])
        chat(self.kp, self.a["me"], "拒绝发往旧身份", 403)

    def test_hidden_roll(self):
        args = dict(count=3, sides=6, mod=-2, action="roll-test", what="秘密判定")
        self.call("hiddenRoll", self.a, 403, **args)
        self.call("hiddenRoll", self.kp, **args)
        host = self.call("hiddenRoll", self.kp, **args)
        self.assertEqual((host["seq"], host["hiddenSeq"]), (0, 1))
        roll = host["hiddenRolls"][0]
        self.assertEqual(roll["total"], sum(roll["values"]) - 2)
        self.assertNotIn("hiddenRolls", self.call("poll", self.kp, hiddenSeq=1))
        public = self.call("roll", self.a, **dict(args, what="公开判定"))
        self.assertEqual(public["rolls"][0]["id"], 1)
        for data in [public, self.call("poll", self.b), self.join("丙")]:
            self.assertNotIn("hiddenRolls", data)
            self.assertNotIn("hiddenSeq", data)
            self.assertNotIn("秘密判定", str(data))

    def test_card_permissions_and_versions(self):
        card = dict(name="调查员", inventory=[dict(name="绷带", qty=2)], secret="仅本地备注")
        view = self.call("saveCard", self.a, data=card)
        self.assertNotIn("仅本地备注", str(view))
        self.assertEqual(self.call("poll", self.b)["cards"], [])
        self.assertNotIn("cards", self.call("poll", self.a, cardRev=view["cardRev"]))
        row = view["cards"][0]
        ref = dict(uid=row["uid"], stamp=row["stamp"])
        for user in (self.a, self.b):
            self.call("saveCard", user, 403, data=card, **ref)
        self.call("editAccess", self.kp, editable=True, **ref)
        self.call("saveCard", self.kp, 409, data=card, **ref)
        ref["stamp"] += 1
        card["inventory"][0]["qty"] = 1
        view = self.call("saveCard", self.a, data=card, **ref)
        self.assertEqual(view["cards"], self.call("poll", self.kp)["cards"])
        self.call("remove", self.kp, member=self.a["me"])
        self.call("poll", self.a, 401)
        self.assertFalse(self.call("poll", self.kp)["cards"][0]["owner"])

    def test_full_room(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            players = [self.kp, self.a, self.b] + list(pool.map(self.join, map(str, range(21))))
            self.call("join", status=400, code=self.kp["code"], name="满员")
            def roll(user):
                return self.call("roll", user, action="test-roll", count=2, sides=6, mod=1)
            list(pool.map(roll, players))
        host = self.call("poll", self.kp)
        self.assertEqual(host["seq"], 24)
        self.assertEqual(roll(self.a)["rolls"], host["rolls"])
        self.assertFalse(any("token" in m for m in host["people"]))
        self.assertEqual([r["id"] for r in host["rolls"]], list(range(24, 0, -1)))
        for r in host["rolls"]:
            self.assertTrue(all(1 <= x <= 6 for x in r["values"]))
            self.assertEqual(sum(r["values"]) + 1, r["total"])

    def test_lock_and_close(self):
        self.call("lock", self.a, 403)
        self.call("close", self.b, 403)
        self.call("lock", self.kp, locked=True)
        self.call("join", status=423, code=self.kp["code"], name="新玩家")
        self.assertTrue(self.call("poll", self.a)["locked"])
        self.call("close", self.kp)
        self.call("poll", self.a, 404)
        self.assertEqual(self.rooms.db.execute("SELECT count(*) FROM dice_rooms").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
