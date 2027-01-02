# -*- coding: utf-8 -*-
"""夜幕手记 · 单文件骰房。使用 Python 3.9 或更高版本，无需安装额外的包。
    py yemu.py              启动骰房（默认在 Windows 打开本机预览）
    py yemu.py --check      仅在内存中进行自检
    py yemu.py --no-browser 保持服务运行，不自动打开浏览器
服务仅在开房者电脑运行，默认监听 127.0.0.1 的 8080 端口，被占用时自动换端口。异地玩家只用浏览器打开邀请链接。
"""
import base64
import zlib
import errno
import json
import os
import re
import secrets
import socket
import sqlite3
import sys
import threading
import time
import unicodedata
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
STATIC = {'/index.html':'text/html; charset=utf-8', '/app.js':'text/javascript; charset=utf-8',
          '/app.css':'text/css; charset=utf-8', '/favicon.svg':'image/svg+xml', '/dice.webp':'image/webp'}

CLOCK = lambda: int(time.time() * 1000)

def clean(value,limit):
    if not isinstance(value,str):
        return ''
    s=unicodedata.normalize('NFKC',value)
    return re.sub(r'[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff]', '', s).strip()[:limit]

def seat(name,kp=False):
    return dict(id=str(uuid.uuid4()),token=str(uuid.uuid4()),name=name,kp=kp,last=0,seen=CLOCK())

def error(msg,status=400):
    return status, {'error':msg}

def card_text(x, maximum, required=False, lines=False):
    if not isinstance(x,str) or len(x)>maximum:
        raise ValueError('文字过长或格式不对。')
    pattern=r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff\u202a-\u202e\u2066-\u2069]' if lines else r'[\x00-\x1f\x7f-\x9f\ud800-\udfff\u202a-\u202e\u2066-\u2069]'
    value=re.sub(pattern,'',x).strip()
    if required and not value:
        raise ValueError('请填写角色名和每项的名称。')
    return value

def checked_card(data,prev,now):
    if not isinstance(data,dict):
        raise ValueError('没有收到有效角色卡。')
    c={k:card_text(data.get(k,''),limit,k=='name',k=='notes') for k,limit in
       [('name',60),('player',60),('age',20),('job',80),('status',100),('notes',10000)]}
    for key in ('tracks','attrs','skills','inventory'):
        rows=data.get(key,[])
        if not isinstance(rows,list) or len(rows)>120:
            raise ValueError('每组最多 120 项。')
        items=[]
        used=set()
        for row in rows:
            if not isinstance(row,dict):
                raise ValueError('无法读取卡片条目。')
            if key=='inventory':
                name=card_text(row.get('name'),60,True)
                qty=row.get('qty')
                if type(qty) is not int or not 0<=qty<=99999:
                    raise ValueError('道具数量应为 0 到 99999 的整数。')
                items.append(dict(name=name,qty=qty,description=card_text(row.get('description',''),300,lines=True)))
            else:
                label=card_text(row.get('label'),32,True)
                if label.lower() in used:
                    raise ValueError('同组数值不能重名。')
                used.add(label.lower())
                value,limit=row.get('value'),row.get('limit')
                if type(value) is not int or abs(value)>99999 or (limit is not None and (type(limit) is not int or not 0<=value<=limit<=99999)):
                    raise ValueError('请检查「'+label+'」的当前值和上限。')
                items.append(dict(label=label,value=value,limit=limit))
        c[key]=items
    identity=data.get('id')
    if not isinstance(identity,str) or not re.fullmatch(r'[a-zA-Z0-9_-]{4,80}',identity):
        identity=str(uuid.uuid4())
    rev=data.get('rev',0)
    if type(rev) is not int or not 0<=rev<9999900000:
        rev=0
    c['id']=prev['id'] if prev else identity
    c['rev']=prev['rev']+1 if prev else rev+1
    c['at']=now
    return c

def card_op(t,me,p,now):
    op=p['op']
    cards=t.setdefault('cards',[])
    uid=p.get('uid','')
    old=next((x for x in cards if x['uid']==uid),None)
    if not me['kp'] and (op!='saveCard' or (uid and (not old or old['owner']!=me['id'] or not old['editable']))):
        return error('只有 KP 或获准的持卡人可以修改。',403)
    if not isinstance(uid,str) or (uid and not old) or (not old and op!='saveCard'):
        return error('这张卡已变更，请重新打开。',409)
    if old and (type(p.get('stamp')) is not int or p['stamp']!=old['stamp']):
        return error('另一端已更新此卡，本次没有覆盖。请返回查看最新版本。',409)
    version=t.get('cardRev',0)+1
    if op=='deleteCard':
        cards.remove(old)
        t['cardRev']=version
        return None
    if not old and len(cards)>=48:
        return error('本房最多 48 张卡，可先导出并移除不使用的卡。')
    owner=p.get('owner',old['owner'] if old else me['id'])
    if not isinstance(owner,str) or (not me['kp'] and owner!=me['id']):
        return error('不能修改其他人的角色卡。',403)
    person=next((x for x in t['people'] if x['id']==owner),None)
    if owner and not person:
        return error('玩家已离开，请重新选择。',409)
    if owner and any(x['owner']==owner and x is not old for x in cards):
        return error('该成员已有角色卡。请在原卡上编辑，或由 KP 先解除分配。',409)
    if op=='saveCard':
        try:
            data=checked_card(p.get('data'),old['data'] if old else None,now)
        except ValueError as exc:
            return error(str(exc))
        if not old and any(x['data']['id']==data['id'] for x in cards):
            data['id']=str(uuid.uuid4())
    else:
        data=old['data']
    if not old:
        old=dict(uid=str(uuid.uuid4()),editable=False,owner=owner)
        cards.append(old)
    if old['owner']!=owner:
        old['editable']=False
    if op=='editAccess':
        old['editable']=p.get('editable') is True and bool(person) and not person['kp']
    old.update(data=data,owner=owner,stamp=version,by=me['name'],changedAt=now)
    t['cardRev']=version
    return None

def unassign(t,member):
    if t.get('threads',{}).pop(member,None):
        owner=next(m for m in t['people'] if m['kp'])
        owner['inbox']=owner.get('inbox',0)+1
    for row in t.get('cards',[]):
        if row['owner']==member:
            t['cardRev']=t.get('cardRev',0)+1
            row.update(owner='',editable=False,stamp=t['cardRev'],changedAt=CLOCK(),by='系统')


def draw_board(stage,me,p):
    if p.get('map',0)!=stage.get('map',0) or p.get('epoch',0)!=stage.get('epoch',0):
        return error('地图已更换，请重新落笔',409)
    lines=stage.setdefault('ink',[])
    mode=p.get('mode')
    if mode=='clear':
        if not me['kp']: return error('仅 KP 可以清空',403)
        stage['ink']=[]
        stage['epoch']=stage.get('epoch',0)+1
    elif mode=='undo':
        for i in range(len(lines)-1,-1,-1):
            if lines[i]['by']==me['id']:
                lines.pop(i)
                break
    elif mode=='pen':
        pts=p.get('pts')
        color=p.get('color')
        if (not isinstance(pts,list) or not 2<=len(pts)<=320 or len(pts)%2
            or not all(type(n) is int and 0<=n<=1000 for n in pts)
            or not isinstance(color,str) or not re.fullmatch('#[0-9a-fA-F]{6}',color)
            or p.get('width') not in (3,7,14)):
            return error('笔迹格式错误')
        if len(lines)>=350:return error('白板已满，请撤销或请 KP 清空')
        lines.append(dict(by=me['id'],pts=pts,width=p['width'],color=color))
    else:return error('未知画笔')

def combat(t,me,p,now):
    stage=t.setdefault('stage',{})
    fight=stage.setdefault('fight',dict(units=[],turn=0,round=0,rev=0))
    if p.get('rev')!=fight['rev']:return error('战况已变化，请核对再行动',409)
    units=fight['units']
    mode=p.get('mode')
    if not me['kp'] and mode!='attack':return error('仅 KP 可管理战斗',403)
    def valid(n,low,high):return type(n) is int and low<=n<=high
    def roll(n):return secrets.randbelow(n)+1
    def rank(n,v):return ['大失败','失败','成功','困难成功','极难成功','大成功'].index(grade(n,v))
    def hurt(unit,n):
        old=unit['hp']
        unit['hp']=min(unit['max'],max(0,old-n))
        if n>=unit['max']:unit['state']='死亡'
        elif unit['state']!='死亡':
            if n*2>=unit['max']:unit['major']=True
            unit['state']=('重伤' if unit.get('major') else '正常') if unit['hp'] else ('濒死' if unit.get('major') else '昏迷')
        return f"{unit['name']} HP {old} → {unit['hp']} · {unit['state']}"
    target=next((u for u in units if u['id']==p.get('target')),None)
    if mode=='add' and not fight['round']:
        name=clean(p.get('name'),24)
        if not name or len(units)>=40 or any(u['name']==name for u in units):return error('名称重复、为空或人数已满')
        if not all(valid(p.get(k),0,999) for k in ('dex','atk','dodge','armor')) or not valid(p.get('max'),1,999) or not valid(p.get('hp'),0,p['max']) or not valid(p.get('die'),2,100):
            return error('请检查战斗数值')
        owner=p.get('owner','')
        if owner and not any(m['id']==owner for m in t['people']):return error('成员已离开')
        u={k:p[k] for k in ('dex','atk','dodge','armor','hp','max','die')}
        u.update(id=str(uuid.uuid4()),owner=owner or '',name=name,state='正常' if u['hp'] else '昏迷')
        units.append(u)
        units.sort(key=lambda x:(-x['dex'],-x['atk']))
        text=name+' 加入战斗'
    elif mode=='remove' and target and not fight['round']:
        units.remove(target)
        text=target['name']+' 离开战斗'
    elif mode=='adjust' and target and valid(p.get('damage'),-999,999):
        text=hurt(target,p['damage'])
    elif mode=='end':
        fight.update(units=[],round=0,turn=0)
        text='结束战斗'
    elif mode in ('start','next') and units and (mode=='start')==(fight['round']==0):
        for i in range(len(units)):
            if not fight['round']:fight['round']=1
            else:
                fight['turn']=(fight['turn']+1)%len(units)
                if not fight['turn']:fight['round']+=1
            if units[fight['turn']]['hp']:break
        else:return error('无人可以行动')
        fight['acted']=False
        text=f"第 {fight['round']} 轮 · {units[fight['turn']]['name']} 行动"
    elif mode=='attack' and target and fight['round']:
        a=units[fight['turn']]
        if not me['kp'] and a['owner']!=me['id']:return error('未轮到你的角色',403)
        if fight.get('acted') or a is target or not a['hp'] or not target['hp']:return error('请检查行动和目标')
        defense=p.get('defense')
        if defense not in ('dodge','atk'):return error('请选择防御')
        x,y=roll(100),roll(100)
        ax,dy=rank(x,a['atk']),rank(y,target[defense])
        counter=defense=='atk'
        label='反击' if counter else '闪避'
        text=f"{a['name']} 攻击 {x} {grade(x,a['atk'])} · {target['name']} {label} {y} {grade(y,target[defense])}"
        pair=None
        if ax>=2 and (ax>dy or (counter and ax==dy)):pair=(a,target)
        elif counter and dy>=2 and dy>ax:pair=(target,a)
        if pair:
            src,dst=pair
            dmg=src['die'] if src is a and ax>=4 else roll(src['die'])
            text+=f" · 伤害 {dmg} − 护甲 {dst['armor']} · "+hurt(dst,max(0,dmg-dst['armor']))
        else:text+=' · 未命中'
        fight['acted']=True
    else:return error('战斗阶段或目标不符')
    fight['last']=text
    fight['rev']+=1
    journal(t,now,'战斗',me['name'],text)

def grade(n, target):
    if n == 1: return '大成功'
    if n == 100 or (target < 50 and n >= 96): return '大失败'
    if n <= target // 5: return '极难成功'
    if n <= target // 2: return '困难成功'
    if n <= target: return '成功'
    return '失败'

def journal(t, now, kind, who, text):
    t['journalRev']=t.get('journalRev',0)+1
    rows=t.setdefault('journal',[])
    rows.append(dict(at=now,kind=kind,who=who,text=text))
    del rows[:-2000]

def voice_exchange(bus, me, p, now):
    # Only short-lived audio in RAM. A new listener starts at the live edge.
    uid=me['id']
    peers=bus['peers']
    frames=bus['frames']
    for key in list(peers):
        if now-peers[key][0]>4000:
            del peers[key]
    frames[:]=[f for f in frames if now-f['at']<1400 and f['by'] in peers]
    if p.get('off'):
        peers.pop(uid,None)
        frames[:]=[f for f in frames if f['by']!=uid]
        return 200,dict(frames=[],peers=[])
    cursor=p.get('cursor')
    if uid not in peers or type(cursor)!=int or cursor>bus['seq']:
        cursor=bus['seq']
    raw=p.get('pcm','')
    if not isinstance(raw,str) or len(raw)%4 or len(raw)>24000 or not re.fullmatch('[A-Za-z0-9+/]*={0,2}',raw):
        return error('语音格式错误')
    if raw:
        if now-peers.get(uid,(0,False,0))[2]<90:
            return error('语音过快',429)
        bus['seq']+=1
        frames.append(dict(at=now,by=uid,id=bus['seq'],pcm=raw))
    peers[uid]=(now,bool(p.get('mic')),now if raw else peers.get(uid,(0,False,0))[2])
    return 200,dict(cursor=bus['seq'],frames=[f for f in frames if f['id']>cursor and f['by']!=uid],
                    peers=[dict(id=k,mic=v[1]) for k,v in peers.items()])

def view(t,code,expires,version,me,seq=-1,ticket=False,card_rev=None,cursors=None):
    ts=CLOCK()
    people=[dict(id=m['id'],name=m['name'],kp=m['kp'],online=ts-m['seen']<65000) for m in t['people']]
    out=dict(code=code,label=t['label'],expires=expires,version=version,seq=t['seq'],
             locked=t['locked'],me=me['id'],people=people)
    out['stage']=dict(t.get('stage',{}),time=ts)
    out['journalRev']=t.get('journalRev',0)
    out['cardRev']=t.get('cardRev',0)
    if out['cardRev']!=card_rev:
        out['cards']=[x for x in t.get('cards',[]) if me['kp'] or x['owner']==me['id']]
    if seq!=t['seq']:
        out['rolls']=[{k:v for k,v in row.items() if k not in ('action','by')} for row in t['rolls']]
    cursors=cursors or {}
    out['chatRev']=me.get('inbox',0)
    if cursors.get('chatRev')!=out['chatRev']:
        out['threads']={k:[{a:b for a,b in msg.items() if a!='action'} for msg in msgs]
                        for k,msgs in t.get('threads',{}).items() if k=='all' or me['kp'] or k==me['id']}
    if me['kp']:
        out['hiddenSeq']=t.get('hiddenSeq',0)
        if cursors.get('hiddenSeq')!=out['hiddenSeq']:
            out['hiddenRolls']=[{k:v for k,v in row.items() if k not in ('action','by')} for row in t.get('hiddenRolls',[])]
    if ticket:
        out['token']=me['token']
    return 200,out

class Rooms:
    def __init__(self,file):
        self.lock=threading.Lock()
        self.audio={}
        self.db=sqlite3.connect(file,check_same_thread=False,timeout=4)
        self.db.executescript("""PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS dice_rooms(code TEXT PRIMARY KEY, expires INTEGER NOT NULL,
             version INTEGER NOT NULL, state TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS media(code TEXT, kind TEXT, content TEXT, PRIMARY KEY(code,kind));
         CREATE TRIGGER IF NOT EXISTS purge_media AFTER DELETE ON dice_rooms BEGIN
           DELETE FROM media WHERE code=OLD.code;
         END;
         CREATE INDEX IF NOT EXISTS room_ttl ON dice_rooms(expires);""")
        self.cleanup()
    def cleanup(self):
        with self.lock, self.db:
            self.db.execute('DELETE FROM dice_rooms WHERE expires<=?',(CLOCK(),))
            self.audio={k:b for k,b in self.audio.items() if b['expires']>CLOCK()}
            self.last_cleanup=CLOCK()
    def run(self,p):
        if not isinstance(p,dict) or not isinstance(p.get('op'),str):
            return error('请求不完整。')
        if CLOCK()-self.last_cleanup>900000:
            self.cleanup()
        with self.lock, self.db:
            return self.execute(p)
    def execute(self,p):
        op=p['op']
        name=clean(p.get('name'),18)
        now=CLOCK()
        sql=self.db.execute
        if op=='create':
            if not name:
                return error('请填写主持人昵称。')
            host=seat(name,True)
            t=dict(label=clean(p.get('label'),36) or name+'的跑团',locked=False,seq=0,people=[host],rolls=[])
            expires=now+86400000
            for _ in range(4):
                code=''.join(secrets.choice(CHARS) for _ in range(10))
                if sql('INSERT OR IGNORE INTO dice_rooms(code,expires,version,state) VALUES(?,?,1,?)',
                       (code,expires,json.dumps(t,ensure_ascii=False))).rowcount:
                    return view(t,code,expires,1,host,ticket=True)
            return error('创建失败，请重试。',503)
        code=p.get('code')
        code=re.sub(r'[-\s]','',code.upper()) if isinstance(code,str) else ''
        if not re.fullmatch(r'[2-9A-HJ-NP-Z]{10}',code):
            return error('请检查 10 位邀请码。')
        row=sql('SELECT expires,version,state FROM dice_rooms WHERE code=?',(code,)).fetchone()
        if not row or row[0]<=now:
            if row:
                sql('DELETE FROM dice_rooms WHERE code=? AND expires<=?',(code,now))
            return error('房间不存在、已结束或已过期。',404)
        expires,version,raw=row
        t=json.loads(raw)
        me=next((m for m in t['people'] if m['token']==p.get('token')),None)
        seq=p.get('seq') if op=='poll' else -1
        if op=='join':
            if me:
                return view(t,code,expires,version,me,ticket=True)
            if not name:
                return error('请输入昵称。')
            if t['locked']:
                return error('房间已锁定，请联系 KP 解锁。',423)
            if len(t['people'])>=24:
                return error('房间已满，最多 24 人。')
            if any(m['name'].lower()==name.lower() for m in t['people']):
                return error('昵称已被使用，请换一个或在原浏览器恢复。')
            me=seat(name)
            t['people'].append(me)
        elif not me:
            return error('你已不在此房间，请重新加入。',401)
        elif op=='ink':
            problem=draw_board(t.setdefault('stage',{}),me,p)
            if problem:return problem
        elif op=='combat':
            problem=combat(t,me,p,now)
            if problem:return problem
        elif op in ('voice','broadcast'):
            live=op=='broadcast'
            if live and not me['kp'] and p.get('pcm'):return error('仅 KP 能分享音源',403)
            bus=self.audio.setdefault(code+(':music' if live else ''),dict(peers={},frames=[],seq=0,expires=expires))
            return voice_exchange(bus,me,p,now)
        elif op=='history':
            return 200,dict(rows=t.get('journal',[]))
        elif op=='media':
            kind=p.get('kind')
            if kind not in ('map','music'): return error('类型无效')
            row=sql('SELECT content FROM media WHERE code=? AND kind=?',(code,kind)).fetchone()
            return 200,dict(data=row[0] if row else '')
        elif op in ('stage','marker','note'):
            stage=t.setdefault('stage',{})
            if op=='marker':
                uid=p.get('uid')
                if uid!=me['id'] and not me['kp']: return error('只能移动自己的棋子',403)
                if not any(m['id']==uid for m in t['people']): return error('成员已离开')
                if p.get('rev')!=stage.get('map',0): return error('地图已更新，请重试')
                xy=[p.get('x'),p.get('y')]
                if not all(type(v) is int and 0<=v<=10000 for v in xy): return error('坐标无效')
                stage.setdefault('pieces',{})[uid]=xy
            elif not me['kp']:
                return error('仅 KP 可以操作',403)
            elif op=='note':
                body=clean(p.get('text'),500)
                if not body: return error('请填写剧情')
                journal(t,now,'剧情',me['name'],body)
            else:
                kind=p.get('kind')
                if kind in ('map','music'):
                    data=p.get('data')
                    prefix='data:image/jpeg;base64,' if kind=='map' else 'data:audio/mpeg;base64,'
                    if not isinstance(data,str) or len(data)>(3000000 if kind=='map' else 14000000):
                        return error('文件过大')
                    if data:
                        if not data.startswith(prefix): return error('媒体格式错误')
                        try: blob=base64.b64decode(data[len(prefix):],validate=True)
                        except ValueError: return error('内容无效')
                        if not blob.startswith(b'\xff\xd8' if kind=='map' else (b'ID3',b'\xff')): return error('文件格式无效')
                        sql('INSERT OR REPLACE INTO media VALUES(?,?,?)',(code,kind,data))
                    else:
                        sql('DELETE FROM media WHERE code=? AND kind=?',(code,kind))
                    stage[kind]=version+1 if data else 0
                    if kind=='map':
                        if not p.get('keep') or not data:
                            stage.update(pieces={},ink=[],epoch=stage.get('epoch',0)+1)
                        journal(t,now,'场景',me['name'],'更新地图' if data else '收起地图')
                    else:
                        stage.update(playing=False,pos=0,start=now)
                elif kind=='play' and stage.get('music'):
                    pos=stage.get('pos',0)+(now-stage['start'] if stage.get('playing') else 0)
                    stage.update(playing=p.get('play') is True,start=now,pos=0 if p.get('reset') else pos)
                else: return error('请先上传素材')
        elif op=='poll':
            if now-me['seen']<25000:
                return view(t,code,expires,version,me,seq,card_rev=p.get('cardRev'),cursors=p)
        elif op in ('saveCard','editAccess','assignCard','deleteCard'):
            problem=card_op(t,me,p,now)
            if problem:
                return problem
        elif op=='chat':
            target=p.get('target')
            action=p.get('action')
            raw=p.get('text')
            if not isinstance(raw,str) or not raw.strip() or len(raw)>500:
                return error('请输入 1 到 500 个字。')
            body='\n'.join(clean(line,500) for line in raw.splitlines()).strip()
            if not body or len(body)>500 or not isinstance(action,str) or not re.fullmatch(r'[a-zA-Z0-9_-]{8,90}',action):
                return error('消息内容或编号无效。')
            key='all'
            if target!='all':
                peer=next((m for m in t['people'] if m['id']==target),None)
                if not peer or peer['kp']==me['kp']:
                    return error('仅限 KP 和房内玩家一对一私聊。',403)
                key=peer['id'] if me['kp'] else me['id']
            messages=t.setdefault('threads',{}).setdefault(key,[])
            if any(x['by']==me['id'] and x['action']==action for x in messages):
                return view(t,code,expires,version,me)
            if now-me.get('sentAt',0)<280:
                return error('发送太快，请稍后再试。',429)
            me['sentAt']=now
            messages.append(dict(by=me['id'],who=me['name'],kp=me['kp'],at=now,text=body,
                                 action=action,id=messages[-1]['id']+1 if messages else 1))
            if key=='all': journal(t,now,'公聊',me['name'],body)
            del messages[:-(200 if key=='all' else 80)]
            for member in t['people']:
                if key=='all' or member['kp'] or member['id']==key:
                    member['inbox']=member.get('inbox',0)+1
        elif op in ('roll','hiddenRoll'):
            hidden=op=='hiddenRoll'
            if hidden and not me['kp']:
                return error('只有 KP 能暗骰。',403)
            records=t.setdefault('hiddenRolls' if hidden else 'rolls',[])
            counter='hiddenSeq' if hidden else 'seq'
            count,sides,mod,action=(p.get(k) for k in ('count','sides','mod','action'))
            field=None
            if 'check' in p:
                card=next((c for c in t.get('cards',[]) if c['uid']==p.get('uid') and (me['kp'] or c['owner']==me['id'])),None)
                if not card: return error('无权使用此卡',403)
                if card['stamp']!=p.get('stamp'): return error('角色卡已更新，请重试',409)
                group=p.get('group')
                if group not in ('skills','attrs','tracks'): return error('检定类别无效')
                field=next((v for v in card['data'][group] if v['label']==p['check']),None)
                if not field or field['value']<0: return error('检定值无效')
                count,sides,mod=1,100,0
            if (not all(type(n) is int for n in (count,sides,mod)) or not 1<=count<=30
                or not 2<=sides<=10000 or not -999<=mod<=999 or not isinstance(action,str)
                or not re.fullmatch(r'[a-zA-Z0-9_-]{8,90}',action)):
                return error('请检查数量、面数和修正值。')
            if any(r['by']==me['id'] and r['action']==action for r in records):
                return view(t,code,expires,version,me)
            if now-me['last']<500:
                return error('掷骰过快，请稍后再掷。',429)
            values=[1+secrets.randbelow(sides) for _ in range(count)]
            me['last']=now
            t[counter]=t.get(counter,0)+1
            records.insert(0,dict(action=action,by=me['id'],id=t[counter],at=now,who=me['name'],kp=me['kp'],
                   what=clean(p.get('what'),48),values=values,sides=sides,mod=mod,total=sum(values)+mod))
            r=records[0]
            if field:
                r['what']=f"{card['data']['name']} · {field['label']} / {field['value']} · {grade(values[0],field['value'])}"
            if not hidden:
                journal(t,now,'公开骰',me['name'],f"{r['what']} {count}D{sides}{mod:+d} {values} = {r['total']}")
            del records[200:]
        elif op=='leave':
            if me['kp']:
                return error('主持人请使用结束房间。')
            unassign(t,me['id'])
            t['people'].remove(me)
        elif op in ('close','remove','lock'):
            if not me['kp']:
                return error('仅主持人可操作。',403)
            if op=='close':
                if not sql('DELETE FROM dice_rooms WHERE code=? AND version=?',(code,version)).rowcount:
                    return error('房间繁忙，请重试。',503)
                self.audio.pop(code,None)
                self.audio.pop(code+':music',None)
                return 200,dict(closed=True)
            if op=='remove':
                if any(not m['kp'] and m['id']==p.get('member') for m in t['people']):
                    unassign(t,p.get('member'))
                t['people']=[m for m in t['people'] if m['kp'] or m['id']!=p.get('member')]
            if op=='lock':
                t['locked']=p.get('locked') is True
        else:
            return error('未知操作。')
        if op in ('leave','remove'):
            gone=me['id'] if op=='leave' else p.get('member')
            if isinstance(gone,str):
                t.get('stage',{}).get('pieces',{}).pop(gone,None)
                self.audio.get(code,{}).get('peers',{}).pop(gone,None)
        me['seen']=now
        if not sql('UPDATE dice_rooms SET version=version+1,state=? WHERE code=? AND version=?',
                   (json.dumps(t,ensure_ascii=False),code,version)).rowcount:
            return error('房间繁忙，请重试。',503)
        if op=='leave':
            return 200,dict(closed=True)
        return view(t,code,expires,version+1,me,seq,op=='join',p.get('cardRev') if op=='poll' else None,p if op=='poll' else None)

class DiceHandler(BaseHTTPRequestHandler):
    server_version='NightDice'
    sys_version=''
    def log_message(self,*args):
        pass
    def reply(self,status,mime,data,api=False):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','private, no-store' if api else 'no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        local_ui=(mime.startswith('text/html') and self.headers.get('Host','').lower() in
                  ('127.0.0.1:'+str(self.server.server_port),'localhost:'+str(self.server.server_port)))
        # Only the local host page can test the HTTPS tunnel entered by its user.
        extra=' https:' if local_ui else ''
        self.send_header('Content-Security-Policy',f"default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'{extra}; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        if api:
            self.send_header('Access-Control-Allow-Origin','*')
            self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.end_headers()
        if self.command!='HEAD' and data:
            self.wfile.write(data)
    def do_GET(self):
        if self.path.split('?')[0]=='/api/instance':
            return self.reply(200,'application/json; charset=utf-8',self.server.probe,True)
        file=ASSETS.get(self.path.split('?')[0])
        if file:
            return self.reply(200,*file)
        self.reply(404,'text/plain',b'Not found')
    do_HEAD=do_GET
    def do_OPTIONS(self):
        if self.path.split('?')[0]=='/api/table':
            return self.reply(204,'text/plain',b'',True)
        self.reply(404,'text/plain',b'')
    def do_POST(self):
        if self.path.split('?')[0]!='/api/table':
            return self.reply(404,'text/plain',b'Not found')
        try:
            size=int(self.headers.get('Content-Length','-1'))
            if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length',[]))!=1 or size<1:
                result=error('缺少请求长度。',411)
            elif size>14100000:
                result=error('请求过长。',413)
            else:
                data=self.rfile.read(size).decode('utf-8')
                fields=json.loads(data)
                large=isinstance(fields,dict) and fields.get('op') in ('saveCard','voice','stage')
                result=error('请求过长。',413) if len(data)>((14100000 if fields['op']=='stage' else 524288) if large else 4000) else self.server.rooms.run(fields)
        except (ValueError,RecursionError,UnicodeError):
            result=error('请求格式有误。')
        except sqlite3.Error:
            result=error('暂时无法连接骰房。',503)
        status,body=result
        self.reply(status,'application/json; charset=utf-8',json.dumps(body,ensure_ascii=False).encode('utf-8'),True)

class DiceServer(ThreadingHTTPServer):
    request_queue_size=64
    allow_reuse_address=False
    def __init__(self,port,rooms):
        self.rooms=rooms
        # Public per-launch marker for matching a tunnel to this process, never a room identifier.
        self.probe=json.dumps({'instance':secrets.token_hex(16)}).encode('ascii')
        self.available=threading.BoundedSemaphore(64)
        super().__init__(('127.0.0.1',port),DiceHandler)
    def service_actions(self):
        with self.rooms.lock:
            now=CLOCK()
            for code,bus in list(self.rooms.audio.items()):
                bus['frames'][:]=[f for f in bus['frames'] if now-f['at']<1400]
                if now>=bus['expires'] or all(now-v[0]>4000 for v in bus['peers'].values()):
                    del self.rooms.audio[code]
    def server_bind(self):
        if os.name=='nt' and hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()
    def process_request(self,request,client_address):
        if not self.available.acquire(False):
            self.shutdown_request(request)
            return
        request.settimeout(12)
        try:
            super().process_request(request,client_address)
        except Exception:
            self.available.release()
            raise
    def process_request_thread(self,*args):
        try:
            super().process_request_thread(*args)
        finally:
            self.available.release()
    def handle_error(self,request,client_address):
        pass

def selftest():
    rooms=Rooms(':memory:')
    try:
        status,host=rooms.run(dict(op='create',name='主持'))
        assert status==200
        status,pl=rooms.run(dict(op='join',code=host['code'],name='玩家'))
        assert status==200
        auth=dict(code=pl['code'],token=pl['token'])
        assert rooms.run(dict(op='lock',**auth))[0]==403
        roll=dict(op='roll',count=3,sides=6,mod=2,action='test0001',**auth)
        status,result=rooms.run(roll)
        assert status==200 and result['seq']==1
        assert rooms.run(roll)[1]['seq']==1
        entry=result['rolls'][0]
        assert sum(entry['values'])+2==entry['total']
        kp=dict(code=host['code'],token=host['token'])
        assert rooms.run(dict(op='poll',**kp))[1]['rolls']==[entry]
        status,c=rooms.run(dict(op='saveCard',data=dict(name='角色',inventory=[dict(name='钥匙',qty=1)]),**auth))
        assert status==200
        card=c['cards'][0]
        assert rooms.run(dict(op='poll',**kp))[1]['cards'][0]['data']['name']=='角色'
        assert rooms.run(dict(op='saveCard',uid=card['uid'],stamp=card['stamp'],data=dict(name='换卡'),**auth))[0]==403
        assert rooms.run(dict(op='close',**kp))[0]==200
        print('自检通过。已验证开房、入房、角色卡、公开骰点和关房。',flush=True)
    finally:
        rooms.db.close()

def open_room_server(rooms):
    # Keep the successfully bound socket instead of releasing it to probe a port.
    for port in (8080,8081,8082,18080,0):
        try:
            return DiceServer(port,rooms)
        except OSError as exc:
            occupied=(exc.errno in (errno.EADDRINUSE,errno.EACCES,10048,10013)
                      or getattr(exc,'winerror',None) in (10048,10013))
            if port==0 or not occupied:
                raise

def main():
    selftest()
    if '--check' in sys.argv:
        return 0
    try:
        folder=(Path(os.environ['LOCALAPPDATA'])/'NightDice' if os.name=='nt' and os.environ.get('LOCALAPPDATA') else ROOT/'data')
        folder.mkdir(parents=True,exist_ok=True)
        rooms=Rooms(folder/'rooms.sqlite')
    except (sqlite3.Error,OSError):
        print('无法打开本机存档，请检查磁盘可写权限和剩余空间。')
        return 1
    try:
        with open_room_server(rooms) as server:
            port=server.server_port
            url=f'http://127.0.0.1:{port}/'
            if port!=8080:
                print(f'8080 端口不可用，已自动改用 {port}。')
            print('夜幕手记已启动（1.2.0 Beta 2）。请保持此窗口开启，电脑不要休眠。')
            print('本机检查网址',url)
            print('本机网址仅供自己使用，不能发给异地玩家。请勿重复启动程序。')
            print('cpolar 管理页 http://127.0.0.1:9200/')
            try:
                with socket.create_connection(('127.0.0.1',9200),timeout=0.5):
                    pass
            except OSError:
                print('本机 9200 端口未响应。骰房可以运行，异地邀请还需要启动 cpolar。')
                print('未安装时，下载 Windows 版 https://www.cpolar.com/download')
                print('已安装时，按 Win+R，输入 services.msc 并回车，找到 Cpolar Service，启动或重新启动它。')
            print(f'cpolar 选择 HTTP，「本地地址」填 {port}。')
            print('在本机房间点「邀请朋友」，粘贴隧道的 HTTPS 公网地址，检查后复制邀请链接。')
            print('收团时先导出记录并关房，再停用对应隧道，最后按 Ctrl+C。',flush=True)
            if os.name=='nt' and '--no-browser' not in sys.argv:
                def preview():
                    try:
                        import webbrowser
                        webbrowser.open(url,new=2)
                    except Exception:
                        print('请手动打开上面的本机网址。')
                threading.Thread(target=preview,daemon=True).start()
            server.serve_forever()
    except KeyboardInterrupt:
        return 0
    except OSError as exc:
        print('无法启动本机服务。系统提示',str(exc))
        return 1
    return 0


# @embed-assets
if __name__=='__main__':
    if 'ASSETS' not in globals():
        sys.exit('请运行 yemu.py。若要从源码构建，请参阅 CONTRIBUTING.md。')
    try:
        status=main()
    except Exception as exc:
        print('骰房无法启动。',type(exc).__name__,str(exc),file=sys.stderr,flush=True)
        status=1
    if status and os.name=='nt' and '--check' not in sys.argv and sys.stdin and sys.stdin.isatty():
        try:
            input('请保留上方提示，按回车退出。')
        except (EOFError,KeyboardInterrupt):
            pass
    sys.exit(status)
