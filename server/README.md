# 在线金榜后端（香港服务器）

零依赖 Node 服务（Node ≥ 18），替代「提交 GitHub Issue → 维护者手动合并」的登榜流程。

## 它做什么

- `POST /api/submissions`：接收 `{ paperId, handle, answers, rubric, ownerToken, ... }`，用服务器上的同一份试卷、**与网页完全相同的判分代码**（[`assets/grading.js`](../assets/grading.js)）重新判分；只信任作答串，不信任客户端报的分数；开卷（`peekedAnswers`）直接拒绝。
- `GET /api/leaderboard?paperId=zebro`：返回排序后的榜单。
- `DELETE /api/entries/:id`：管理员删条目（`Authorization: Bearer $ADMIN_TOKEN`）。
- `GET /api/health`：健康检查。

规则：

- 署名按「卷册 + 署名（不区分大小写）」唯一，第一个提交的浏览器持有该署名（`ownerToken` 存在 localStorage，服务端只存哈希），别人不能顶替。
- 同一署名只保留个人最佳。
- 单 IP 默认每 10 分钟最多 10 次提交（在读取请求体之前判断），请求体上限 4 KB（超限返回 413）。
- 来源检查：带 `Origin` 的 POST 必须在 `ALLOWED_ORIGINS` 白名单内，这能挡住其他网站的浏览器请求；不带 `Origin` 的非浏览器请求仍可提交，但同样要经过重新判分和限频。
- `TRUST_PROXY=1` 时按 `X-Forwarded-For` 第一个地址限频，**只能**在会覆盖该请求头的反向代理（如默认配置的 Caddy）后面开启，否则客户端可伪造 IP 绕过限频。
- 数据存成单个 JSON 文件：先原子写盘（临时文件 + rename），成功后才更新内存，写盘失败不会出现“接口报错但榜单已变”。

> [!NOTE]
> 答案就在公开的 `exams/*.json` 里，服务器复核只能保证「分数和作答串对得上」，防不住照着答案填。真正兜底的是管理员删除接口。

## 本地运行

```sh
node --test server/leaderboard-server.test.mjs
ADMIN_TOKEN=dev node server/leaderboard-server.mjs   # http://127.0.0.1:8787
```

前端在 `index.html` 的 `<meta name="leaderboard-api">` 里配置 API 地址；本地联调可临时改成 `http://127.0.0.1:8787`，并用 `python3 -m http.server 4173` 起静态页（`localhost:4173` 已在默认白名单里）。

## 部署到香港服务器（systemd + Caddy）

> [!NOTE]
> 线上 `exam-api.monouma.com` 以 Docker 容器（`node:24-bookworm-slim`，只监听回环 8787，只读根文件系统）跑在 Caddy 后面。下面的 systemd 方案适合没有 Docker 的机器。

部署时服务端需要三样文件：`server/leaderboard-server.mjs`、`assets/grading.js`、`exams/`。

以 Debian/Ubuntu 为例，假设 API 域名为 `exam-api.monouma.com`：

1. DNS：给 `exam-api.monouma.com` 加一条 A 记录，指向服务器 IP。
2. 安装 Node 18+ 和 Caddy。
3. 拉代码、建用户和数据目录：
   ```sh
   sudo useradd --system --no-create-home examlb
   sudo git clone https://github.com/321sssrt-bit/linguistics-exam-for-gpt.git /opt/linguistics-exam-for-gpt
   sudo mkdir -p /var/lib/exam-leaderboard && sudo chown examlb /var/lib/exam-leaderboard
   ```
4. 配置环境变量：
   ```sh
   sudo cp /opt/linguistics-exam-for-gpt/server/deploy/exam-leaderboard.env.example /etc/exam-leaderboard.env
   sudo sed -i "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" /etc/exam-leaderboard.env
   sudo chmod 600 /etc/exam-leaderboard.env
   ```
5. 启动服务：
   ```sh
   sudo cp /opt/linguistics-exam-for-gpt/server/deploy/exam-leaderboard.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now exam-leaderboard
   ```
6. 反代 + HTTPS：把 `server/deploy/Caddyfile` 的内容追加到 `/etc/caddy/Caddyfile`，然后 `sudo systemctl reload caddy`。
7. 验证：`curl https://exam-api.monouma.com/api/health`。

更新试卷或代码：`cd /opt/linguistics-exam-for-gpt && sudo git pull && sudo systemctl restart exam-leaderboard`（只改试卷时不重启也行，服务端会按文件修改时间自动重新加载）。

## 管理

```sh
# 查看榜单
curl -s https://exam-api.monouma.com/api/leaderboard?paperId=zebro
# 删除作弊条目
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" https://exam-api.monouma.com/api/entries/<id>
# 备份
sudo cp /var/lib/exam-leaderboard/leaderboard.json ~/leaderboard-$(date +%F).json
```
