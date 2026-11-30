import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import {XMLParser} from 'fast-xml-parser';
import {publicationCopy} from '../../topic-desk/copy.mjs';

export const categories = {
  sports: '体育新闻', social: '球星动态', trailers: '流媒体预告'
};
export const states = ['inbox', 'shortlist', 'archived'];
export const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
export const shorten = (value, length) => [...value].slice(0, length).join('');

export function httpsUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : '';
  } catch { return ''; }
}

export function instagramPost(value) {
  const url = httpsUrl(value);
  if (!url) return '';
  const link = new URL(url);
  if (!['instagram.com', 'www.instagram.com'].includes(link.hostname)) return '';
  const post = link.pathname.match(/^\/(p|reel|tv)\/([\w-]{4,30})\/?$/);
  return post ? `https://www.instagram.com/${post[1]}/${post[2]}/` : '';
}

export function keyFor(raw) {
  const url = new URL(raw.url);
  const ig = instagramPost(raw.url);
  const key = ig ? `ig/${url.pathname.split('/')[2]}` : url.href;
  return createHash('sha256').update(key).digest('hex').slice(0, 24);
}

export function isoDate(value) {
  if (typeof value === 'number') value = value < 1e12 ? value * 1000 : value;
  const date = new Date(value ?? '');
  return Number.isNaN(+date) ? '' : date.toISOString();
}

export function rssItems(xml) {
  const parser = new XMLParser({ignoreAttributes:false, processEntities:false});
  const input = parser.parse(xml)?.rss?.channel?.item ?? [];
  return [input].flat().filter(item => item?.title && typeof item.link === 'string').map(item => ({
    title: clean(load(String(item.title)).text()).replace(/ - (?:Netflix|Apple|Apple TV Press)$/i,''), url: httpsUrl(item.link),
    published: isoDate(item.pubDate), summary:clean(load(String(item.description || '')).text()),
    image:/^image\//.test(item.enclosure?.['@_type'] || '') ? httpsUrl(item.enclosure['@_url']) : ''
  })).filter(item => item.url);
}

export function markdown(item) {
  const title = publicationCopy(item.title);
  return [title && `# ${title}`,publicationCopy(item.body),publicationCopy(item.tags)]
    .filter(Boolean).join('\n\n') + '\n';
}

export const paragraphs = value => String(value ?? '').split(/\n+/).map(clean).filter(Boolean);
const folded = value => clean(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
export function hasDraftMaterial(raw) {
  const headline = folded(raw.title);
  return paragraphs(publicationCopy(raw.summary)).some(part => {
    const fact = folded(part);
    return !part.includes(' | ') && fact.length >= 12 && fact !== headline &&
      !(headline && (fact.startsWith(headline) && fact.length - headline.length < 15));
  });
}

export function plainDraft(raw, translated) {
  const title = clean(publicationCopy(translated?.title || raw.title))
    .replace(/3 身体问题/g,'三体').replace(/温比/g,'文班亚马').replace(/温班亚马/g,'文班亚马');
  const copy = paragraphs(publicationCopy(translated?.summary || raw.summary)).filter(part => folded(part) !== folded(title));
  const english = !/[\u3400-\u9fff]/.test(title);
  const limit = 20;
  const subject = title.match(/[《“「]([^》”」]+)[》”」]/)?.[1];
  let shortTitle = title;
  if (!english && [...title].length > limit) {
    const leading = title.split(/[，。！？｜：]/)[0];
    shortTitle = [...leading].length >= 8 && [...leading].length <= limit
      ? leading
      : shorten(title, limit - 1) + '…';
  }
  if (raw.source === 'WNBA 官方' && /WNBA Assists Week/i.test(raw.title)) {
    const singleGame = raw.summary?.match(/\b(\d+) (?:assists|dimes) (?:apiece|in a single game)\b/i);
    shortTitle = singleGame ? `WNBA赛季回顾：单场${singleGame[1]}次助攻` : 'WNBA赛季助攻集锦';
  } else if (raw.source === 'WNBA 官方' && /WNBA Defense Week/i.test(raw.title)) {
    shortTitle = 'WNBA赛季回顾：盖帽与抢断';
  }
  if (raw.category === 'trailers' && subject && [...subject].length <= 15) {
    shortTitle = `《${subject}》预告`;
  }
  const tags = {
    sports: raw.source === 'NBA 官方' ? '#NBA #篮球 #体育新闻' : `#${raw.sport || (raw.source.includes('戴维斯杯') ? '网球' : '体育')} #体育新闻`,
    social: raw.source.startsWith('Instagram') ? '#球星动态 #Instagram' : '#球星动态 #网球',
    trailers: `#${raw.platform?.replace(/[^\p{L}\p{N}]/gu, '') || '流媒体'} #影视资讯 #流媒体预告`
  };
  const body = hasDraftMaterial(raw) ? copy.join('\n\n') : '';
  return {
    title: shortTitle, body, tags: tags[raw.category],
    method: !body ? '待补素材' : translated ? '机翻待校对' : english ? '原文待改写' : '待校对'
  };
}
