// 云端采集：打开大赛官方投票页（无窗口 Chrome），读每位选手票数，传到拉票页存档。
// 一轮连跑约 5 小时 40 分，每分钟采一次；跑完自己再启动下一轮，接力不断（GitHub 定时任务常常几小时才跑一次，只当备用）。
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const VOTE_URL = 'https://ai-contest-vote-06682.app.workbuddy.host/?sharecode=ZY637YTM2G&shareId=4c16f31f49dc438d9106fa589db2838f';
const PUSH_URL = 'https://toupiao-czm.pages.dev/api/push';
const CHROME = process.env.CHROME || 'google-chrome';
// 身份令牌：GitHub 每次签发，网站验证是本仓库才收
async function token() {
  const r = await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=toupiao-czm', { headers: { Authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
  return (await r.json()).value;
}
const ROUND_MS = Number(process.env.ROUND_MS || 340 * 60 * 1000);
const PROF = path.join(os.tmpdir(), 'czm-profile');

function dump() {
  return new Promise((resolve, reject) => execFile(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    `--user-data-dir=${PROF}`, '--virtual-time-budget=10000', '--dump-dom', VOTE_URL],
    { maxBuffer: 20 * 1024 * 1024, timeout: 60000 }, (e, out) => e ? reject(e) : resolve(out)));
}

async function once() {
  const dom = await dump();
  const stats = {};
  for (const m of dom.matchAll(/data-vcount="(\d+)">★\s*(\d+)\s*票/g)) stats[m[1]] = Number(m[2]);
  const voters = Number((dom.match(/id="sVoters">(\d+)/) || [])[1] || 0);
  if (Object.keys(stats).length < 27 || !voters) return console.log(`没读全：${Object.keys(stats).length} 人，投票人数 ${voters}`);
  const r = await fetch(PUSH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + await token(), 'User-Agent': 'czm-collector/1.0' }, body: JSON.stringify({ stats, voters }) });
  console.log(new Date().toISOString(), r.status, voters, '人投票，陈志明', stats[14], '票', await r.text());
}

// 比赛 12 月 2 日结束，北京时间 12 月 3 日 0 点起不再采集
const STOP_AT = Date.parse('2026-12-03T00:00:00+08:00');
if (Date.now() >= STOP_AT) { console.log('比赛已结束，不再采集'); process.exit(0); }
const end = Math.min(Date.now() + ROUND_MS, STOP_AT);
while (true) {
  const t0 = Date.now();
  try { await once(); } catch (e) { console.log('出错：', e.message); }
  if (Date.now() + 60000 > end) break;
  await new Promise(r => setTimeout(r, Math.max(5000, 60000 - (Date.now() - t0))));
}
// 接力：比赛没结束就启动下一轮（用本次运行自带的令牌，只能动这个仓库）
if (Date.now() < STOP_AT && process.env.GH_TOKEN) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/collect.yml/dispatches`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'czm-collector/1.0' },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || 'main' })
  });
  console.log('启动下一轮：', r.status);
}
