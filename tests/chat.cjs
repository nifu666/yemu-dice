const a = require('node:assert/strict'),
  R = require('react');
const people = [{
  id: 'host',
  kp: true,
  name: '老王'
}, {
  id: 'bob',
  kp: false,
  name: '阿明'
}, {
  id: 'cat',
  kp: false,
  name: '阿橘'
}];
const jump = {
    current: null
  },
  calls = [],
  props = {
    online: true,
    jump,
    action: async (...args) => calls.push(args),
    room: {
      me: 'host',
      people,
      threads: {
        bob: [{
          id: 1,
          at: 1,
          by: 'bob',
          who: '阿明',
          text: '私信1'
        }]
      }
    }
  };
let state = [],
  k = 0;
R.useState = v => {
  let i = k++;
  if (!(i in state)) state[i] = v;
  return [state[i], x => {
    state[i] = typeof x === 'function' ? x(state[i]) : x;
  }];
};
R.useRef = v => {
  let i = k++;
  return state[i] ?? (state[i] = {
    current: v
  });
};
R.useEffect = fn => fn();
const {
  Chat
} = require('../.build/chat.cjs');
function walk(e) {
  if (!e?.props) return [];
  return [e, ...[e.props.children].flat(Infinity).flatMap(walk)];
}
function draw() {
  k = 0;
  return walk(Chat(props));
}
function find(type) {
  return draw().find(e => e.type === type).props;
}
function write(t) {
  find('textarea').onChange({
    target: {
      value: t
    }
  });
}
async function send() {
  find('form').onSubmit({
    preventDefault() {}
  });
  await new Promise(resolve => setTimeout(resolve, 5));
}
;
(async () => {
  a.equal(find('button')['aria-label'], '打开聊天 (1)');
  find('button').onClick();
  write('公聊草稿');
  jump.current('bob');
  a.equal(find('textarea').value, '');
  write('发给阿明');
  jump.current('cat');
  a.equal(find('textarea').value, '');
  jump.current('bob');
  a.equal(find('textarea').value, '发给阿明');
  await send();
  a.equal(calls[0][1].target, 'bob');
  find('select').onChange({
    target: {
      value: 'all'
    }
  });
  a.equal(find('textarea').value, '公聊草稿');
  await send();
  a.equal(calls[1][1].target, 'all');
  state = [];
  props.room.me = 'cat';
  draw();
  jump.current('host');
  a.deepEqual(draw().filter(e => e.type === 'option').map(e => e.props.value), ['all', 'host']);
  write('私聊KP');
  await send();
  a.equal(calls[2][1].target, 'host');
  console.log('Chat component checks passed: unread notification, draft isolation, KP and PL targeting, room-wide send');
})();
