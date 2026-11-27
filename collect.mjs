// 云端采集：打开大赛官方投票页（无窗口 Chrome），读每位选手票数，传到拉票页存档。
// 一轮跑约 9 分半，每分钟采一次；GitHub 定时任务每 10 分钟启动一轮。
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const VOTE_URL = 'https://ai-contest-vote-06682.app.workbuddy.host/?sharecode=ZY637YTM2G&shareId=4c16f31f49dc438d9106fa589db2838f';
const PUSH_URL = 'https://toupiao-czm.pages.dev/api/push';
const CHROME = process.env.CHROME || 'google-chrome';
const KEY = process.env.PUSH_KEY;
const ROUND_MS = Number(process.env.ROUND_MS || 9.5 * 60 * 1000);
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
  const r = await fetch(PUSH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-push-key': KEY, 'User-Agent': 'czm-collector/1.0' }, body: JSON.stringify({ stats, voters }) });
  console.log(new Date().toISOString(), r.status, voters, '人投票，陈志明', stats[14], '票', await r.text());
}

const end = Date.now() + ROUND_MS;
while (true) {
  const t0 = Date.now();
  try { await once(); } catch (e) { console.log('出错：', e.message); }
  if (Date.now() + 60000 > end) break;
  await new Promise(r => setTimeout(r, Math.max(5000, 60000 - (Date.now() - t0))));
}
