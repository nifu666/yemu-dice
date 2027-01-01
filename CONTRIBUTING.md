# 开发与贡献

欢迎提交中文反馈、修复和测试。复现问题时请使用临时房间和虚构数据，避免上传真实角色卡、邀请链接、聊天内容或数据库。

## 构建单文件版

使用 Python 3.9+、Node.js 22 或 24、npm。在仓库根目录运行以下命令。构建脚本调用 `python`，请先确认该命令对应 Python 3。

```console
npm ci
npm run build
npm test
```

单独运行骰房只需 Python。如果系统只有 `python3` 命令，可以依次运行 `npm run typecheck`、`npm run bundle`、`python3 scripts/build.py` 与 `python3 tests/run.py`。

| 文件 | 职责 |
| --- | --- |
| `server.py` | Python 服务端模板。房间状态、权限、SQLite、HTTP 接口和启动流程。 |
| `web/room.tsx` | 开房、入房、身份恢复、轮询、公开骰与暗骰。 |
| `web/chat.tsx`、`web/invite.tsx` | 群聊与私聊、邀请链接和隧道校验。 |
| `web/cards.tsx`、`web/editor.tsx`、`web/roles.ts`、`web/transfer.ts` | 角色卡管理、字段、导入和导出。 |
| `assets/` | 入口 HTML、图标、骰子插画。 |
| `scripts/build.py` | 将前端、资源与许可声明嵌入模板，输出根目录的 `yemu.py`。 |
| `tests/` | 独立启动、回环 HTTP 集成测试、聊天组件逻辑测试。 |

## 提交前

1. 在源文件中修改，重新构建并同时提交生成的 `yemu.py`。更新运行时依赖时同步更新锁文件和第三方许可声明。
2. 运行测试。测试会在临时目录中创建数据库，并使用本机随机端口。聊天组件测试模拟 React 状态，界面调整仍需在浏览器里检查。
3. 用两个浏览器配置文件测试 KP 和 PL。涉及私聊时再加第三位成员，检查无关成员的响应数据。暗骰不能出现在玩家的响应或公开导出中。
4. 查看 `git diff --stat` 和 `git status`，确认没有提交本地文件。描述变更、验证步骤及对旧房间的影响。
