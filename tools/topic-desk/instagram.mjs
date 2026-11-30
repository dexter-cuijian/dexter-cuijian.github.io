import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {clean, instagramPost, isoDate, shorten} from './core.mjs';

const run = promisify(execFile);
const bundled = fileURLToPath(new URL('.venv/bin/gallery-dl', import.meta.url));
const executable = process.env.GALLERY_DL || (existsSync(bundled) ? bundled : 'gallery-dl');
export function instagramAccount(value) {
  return /^[a-zA-Z0-9_.]{1,30}$/.test(value) && /[a-zA-Z0-9_]/.test(value) ? value.toLowerCase() : '';
}

export async function gallery(link, destination) {
  const args = ['--config-ignore', '--http-timeout', '8', '--retries', '0'];
  if (process.env.IG_COOKIES) args.push('--cookies', process.env.IG_COOKIES);
  if (destination) {
    args.push('-D', destination, '-o', 'extractor.instagram.include=posts');
  } else {
    args.push('-j', '--post-range', '1-5');
  }
  try {
    const {stdout} = await run(executable, [...args, '--', link], {
      timeout: destination ? 100000 : 22000, maxBuffer: 4_000_000,
      env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/API_KEY|IG_COOKIES/.test(name)))
    });
    if (destination) return [];
    const rows = JSON.parse(stdout);
    const posts = new Map();
    for (const row of rows) {
      if (row?.[0] !== 3) continue;
      const meta = row[2];
      const id = meta?.post_shortcode;
      const caption = clean(meta?.description);
      const account = meta?.owner?.username || meta?.username || '';
      const url = instagramPost('https://www.instagram.com/p/' + id + '/');
      if (!id || !url) continue;
      const raw = posts.get(id) || {
        title: shorten(caption || (account ? '@'+account+' 更新了 Instagram' : 'Instagram 原帖'), 140),
        summary: caption, url, category:'social', source:'Instagram' + (account ? ' @'+account : ''),
        published:isoDate((meta.post_date || '').replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, '$1T$2Z')),
        assets:[]
      };
      const file = new URL(row[1]);
      if (file.protocol === 'https:' && /(?:^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(file.hostname)) {
        const kind = meta.extension === 'mp4' ? 'video' : 'image';
        if (!raw.assets.some(asset => asset.url === file.href)) raw.assets.push({kind, url:file.href});
      }
      posts.set(id, raw);
    }
    if (!posts.size) throw new Error('empty');
    return [...posts.values()];
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('gallery-dl 未安装');
    throw new Error('Instagram 未返回素材，当前连接或登录会话可能受限');
  }
}
