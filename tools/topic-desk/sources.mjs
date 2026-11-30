import {load} from 'cheerio';
import {clean, hasDraftMaterial, httpsUrl, isoDate, rssItems} from './core.mjs';
import {publicationCopy} from '../../topic-desk/copy.mjs';

const newsSearch = query => 'https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=' + encodeURIComponent(query);
export const sources = [
  {id:'nba', name:'NBA 官方', category:'sports', url:'https://www.nba.com/news'},
  {id:'davis', name:'戴维斯杯官方', category:'sports', url:'https://www.daviscup.com/en/news'},
  {id:'wta', name:'WTA 官方', category:'social', url:'https://www.wtatennis.com/news/social-buzz'},
  {id:'netflix', name:'Netflix Tudum · 新闻索引', platform:'Netflix', category:'trailers',
    url:newsSearch('site:netflix.com/tudum (trailer OR teaser) when:30d'), rss:true, index:true},
  {id:'prime', name:'About Amazon', platform:'Prime Video', category:'trailers',
    url:'https://www.aboutamazon.com/news/entertainment'},
  {id:'disney', name:'Disney 官方预告', platform:'Disney', category:'trailers',
    url:'https://thewaltdisneycompany.com/trailers/'},
  {id:'skyfootball',name:'Sky Sports 足球',sport:'足球',category:'sports',url:'https://www.skysports.com/rss/11095',rss:true},
  {id:'skysports',name:'Sky Sports 综合',category:'sports',url:'https://www.skysports.com/rss/12040',rss:true},
  {id:'skyf1',name:'Sky Sports F1',sport:'F1',category:'sports',url:'https://www.skysports.com/rss/12433',rss:true},
  {id:'mlb',name:'MLB 官方',sport:'棒球',category:'sports',url:'https://www.mlb.com/news'},
  {id:'nhl',name:'NHL 官方',sport:'冰球',category:'sports',url:'https://www.nhl.com/news/'},
  {id:'wnba',name:'WNBA 官方',sport:'篮球',category:'sports',url:'https://www.wnba.com/news'},
  {id:'ufc',name:'UFC 官方',sport:'综合格斗',category:'sports',url:'https://www.ufc.com/trending/all'},
  {id:'paramount',name:'Paramount+ 新闻室',platform:'Paramount+',category:'trailers',url:'https://www.paramountpressexpress.com/paramount-plus/releases/'},
  {id:'apple', name:'Apple TV Press · 新闻索引', platform:'Apple TV', category:'trailers',
    url:newsSearch('site:apple.com/tv-pr (trailer OR teaser) when:30d'), rss:true, index:true},
];

export async function fetchText(url, limit = 8_000_000, timeout = 12000) {
  const signal = AbortSignal.timeout(timeout);
  const response = await fetch(url, {
    signal, headers:{'User-Agent':'Mozilla/5.0', Accept:'text/html, application/xml;q=0.9, */*;q=0.8'}
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw new Error('返回内容超出大小上限');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function readCards($, source) {
  const specs = {
    nba: ['article a[class*="HeadlineLink"], a[class*="HeroArticleTile_link"], a[class*="RowArticleTile_rat"]', 'h2,h3,h4,[class*="__title"],[class*="Title__"]'],
    wta: ['a[href^="/news/"]', 'h2,h3,h4,[class*="__title"]'],
    davis: ['a[class*="articleCard_floatingLink"]', ''],
    prime: ['.promo-card-v2__title a', ''],
    paramount:['a.release-link[href*="view="]','h2,h3,h4,h5,[class*="title"]'],
    mlb:['.article-navigation__item a[href^="/news/"]',''],
    nhl:['a.nhl-c-card-wrap.-story[href^="/news/"]','h2,h3,h4'],
    wnba:['[class*="newsAndArchiveTile__text"] > a[href*="/news/"]','h2,h3,h4'],
    ufc:['a.c-card--grid-card-trending[href*="/news/"]','h2,h3,h4,[class*="__headline"]']
  };
  if (source.id === 'disney') {
    return $('button[data-block="video"][data-id]').toArray().map(node => {
      const button = $(node);
      const img = button.find('img').first();
      const hash = button.attr('data-id');
      if (!/^\d+$/.test(hash)) return null;
      return {
        title: clean(img.attr('alt')), url: source.url + '#trailer-' + hash,
        image: httpsUrl(img.attr('src'), source.url)
      };
    }).filter(item => item?.title);
  }
  const [selector, headline] = specs[source.id];
  return $(selector).toArray().map(node => {
    const a = $(node);
    const url = httpsUrl(a.attr('href')?.replace(/^\/index%2ephp(?=\/news\/)/i,''), source.url);
    if (!url || new URL(url).hostname !== new URL(source.url).hostname) return null;
    if (source.id === 'wta' && !/\/news\/\d+\//.test(url)) return null;
    const card = a.closest('article, [class*="articleCard_"], [class*="promo-card-v2"]:not(.promo-card-v2__title)');
    const title = clean(headline ? a.find(headline).first().text() || a.attr('aria-label') || a.children().first().text() || a.text() : a.text());
    if (['prime','paramount'].includes(source.id) && !/teaser|trailer|first look/i.test(title+' '+url)) return null;
    const img = card.add(a).find('img').first();
    let date = card.find('time').first().attr('datetime') || card.find('time').first().text();
    if (!date && source.id === 'nba') date = card.find('[class*="tilePublicationDate"],[class*="tileDate"]').first().text();
    return {
      title, url, published:isoDate(date),
      summary: clean(card.add(a).find('p[class*="Description"],p[class*="escription"],[class*="tileExcerpt"],[class*="tileSub"],header p').first().text()),
      image: httpsUrl(img.attr('src') || img.attr('data-src'), source.url)
    };
  }).filter(item => item?.title?.length >= 12);
}

function headlineMeta($, key) {
  return $('meta[property="' + key + '"],meta[name="' + key + '"]').first().attr('content');
}

export function articleParagraphs($, title, hostname) {
  const selector = {
    'www.wnba.com':'[class*="Article__story"] p,[class*="Article__story"] li',
    'www.mlb.com':'.story-part.markdown p',
    'www.aboutamazon.com':'[class*="article-body"] p,[class*="article-body"] [class*="rich-text"],article .RichTextArticleBody p',
    'www.paramountpressexpress.com':'.release-content p, article p, main p',
    'movies.disney.com':'.desc p,.synopsis p',
    'www.skysports.com':'.sdc-article-body p,.article__body p'
  }[hostname] || 'article p,main p,.synopsis p,.field--name-body p';
  const candidates = [...new Set($(selector).toArray()
    .filter(node => !$(node).closest('aside, nav, footer, blockquote, .twitter-tweet, [class*="related-content"], [class*="recommend"], [class*="dynamicinclude"], [class*="promo"], [class*="caption"], [class*="Caption"]').length)
    .map(node => clean(publicationCopy($(node).text())))
    .filter(text => text.length >= 65 && !/^(?:copyright|sign up|subscribe|for more information|follow us|watch now|download .* app)/i.test(text))
    .filter(text => hasDraftMaterial({title,summary:text})))];
  if (hostname === 'www.wnba.com' && /Week.*(?:20\d\d|Playmakers|Rim Protectors)/i.test(title)) {
    const counted = /\b\d[\d,.]*[ -](?:career |single-game )?(?:assists?|blocks?|rebounds?|steals?|dimes|points)\b/i;
    const ranked = /\brank(?:s|ed)? No\. \d+\b/i;
    const specificity = text => counted.test(text) ? 2 : Number(ranked.test(text));
    candidates.sort((a,b) => specificity(b)-specificity(a));
  }
  return candidates.slice(0,3);
}

async function article(raw) {
  const $ = load(await fetchText(raw.url, 6_000_000, 6500));
  const metadata = $('script[type="application/ld+json"]').toArray().flatMap(node => {
    try {
      const json = JSON.parse($(node).text());
      return [json].flat().flatMap(value => value?.['@graph'] || value || []);
    } catch { return []; }
  });
  const story = metadata.find(value => /Article|NewsArticle|BlogPosting/.test(value['@type']));
  const relatedVideo = metadata.find(value => value['@type'] === 'VideoObject');
  const title = clean(story?.headline || $('main h1,article h1').first().text() || headlineMeta($,'og:title')) || raw.title;
  const description = clean(story?.description || headlineMeta($, 'og:description') || headlineMeta($, 'description'));
  const paragraphs = articleParagraphs($,title,new URL(raw.url).hostname);
  const summary = [...new Set([...paragraphs,publicationCopy(description)].filter(text => hasDraftMaterial({title,summary:text})))].slice(0,3).join('\n\n');
  const image = httpsUrl(headlineMeta($, 'og:image'), raw.url);
  const video = httpsUrl(relatedVideo?.contentUrl || relatedVideo?.embedUrl || headlineMeta($, 'og:video:secure_url') || headlineMeta($, 'og:video'), raw.url);
  const embedded = [...$('iframe[src], iframe[data-src]')].map(node => httpsUrl($(node).attr('data-src') || $(node).attr('src'), raw.url))
    .find(url => /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/[\w-]{11}/.test(url));
  const socialLink = $('a[href*="instagram.com/p/"],a[href*="instagram.com/reel/"]').first().attr('href');
  const knownVideo = video || embedded || '';
  const youtube = knownVideo.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/);
  return {...raw, title,
    summary:summary || raw.summary, image:image || raw.image,
    published:isoDate(story?.datePublished || headlineMeta($, 'article:published_time') || $('article time').first().attr('datetime')) || raw.published,
    video:youtube ? 'https://www.youtube.com/watch?v='+youtube[1] : knownVideo, socialLink: httpsUrl(socialLink)};
}

async function disneyVideo(raw, html) {
  const nonce = html.match(/"nonce":"([a-f0-9]+)"/)?.[1];
  const post = raw.url.match(/#trailer-(\d+)$/)?.[1];
  if (!nonce || !post) return raw;
  const form = new FormData();
  for (const [key,value] of Object.entries({action:'twdcus_render_block',post_id:post,block:'video',nonce})) form.set(key,value);
  const response = await fetch('https://thewaltdisneycompany.com/wp/wp-admin/admin-ajax.php',{
    method:'POST',body:form,signal:AbortSignal.timeout(6000),redirect:'error'
  });
  if (!response.ok) {
    await response.body?.cancel();
    return raw;
  }
  const $ = load(await response.text());
  const iframe = $('iframe[src]').first();
  const video = iframe.attr('src')?.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/);
  return {...raw,video:video ? 'https://www.youtube.com/watch?v='+video[1] : '',
    videoTitle:clean(iframe.attr('title'))};
}

const slug = value => clean(value).normalize('NFKD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,160);
const catalogMatch = (a,b) => {
  const x = slug(a);
  const y = slug(b);
  return x.length >= 8 && (x === y || y.startsWith(x+'-') || x.startsWith(y+'-') && y.length >= 12);
};

async function officialDetail(raw, source, html, netflixCatalog) {
  let candidates = [];
  if (source.id === 'disney') {
    candidates = ['https://movies.disney.com/'+slug(raw.title)];
  } else if (source.id === 'apple') {
    const name = raw.title.split(' - ')[0];
    candidates = ['https://www.apple.com/tv-pr/originals/'+slug(name)+'/'];
    if (raw.published) {
      const month = new Date(new Date(raw.published).setUTCDate(1));
      for (let i=0;i<2;i++) {
        candidates.push('https://www.apple.com/tv-pr/news/'+month.toISOString().slice(0,7).replace('-','/')+'/'+slug(name)+'/');
        month.setUTCMonth(month.getUTCMonth()-1);
      }
    }
  } else if (source.id === 'netflix' && netflixCatalog) {
    const $ = load(netflixCatalog);
    candidates = $('a[href^="/tudum/articles/"],a[href^="/tudum/videos/"]').toArray()
      .filter(node => catalogMatch(raw.title,$(node).text()))
      .map(node => httpsUrl($(node).attr('href'),'https://www.netflix.com'))
      .filter(url => url && new URL(url).hostname === 'www.netflix.com').slice(0,2);
  }
  const videoJob = source.id === 'disney' ? disneyVideo(raw,html).catch(() => raw) : Promise.resolve(raw);
  const details = await Promise.all(candidates.map(url => article({...raw,url}).catch(() => null)));
  const found = details.find(detail => detail && catalogMatch(raw.title.split(' - ')[0],detail.title) &&
    hasDraftMaterial(detail));
  const video = await videoJob;
  return found ? {...video,detailUrl:found.url,summary:found.summary,image:raw.image || found.image,video:video.video || found.video} : video;
}

export async function fetchSource(source, seen) {
  const html = await fetchText(source.url).catch(error => {
    if (error.name !== 'TimeoutError' && error.message !== 'fetch failed') throw error;
    return fetchText(source.url,8_000_000,8500);
  });
  let initial = source.rss ? rssItems(html) : readCards(load(html), source);
  initial = [...new Map(initial.map(item => [item.url,item])).values()]
    .filter(item => !source.index || /trailer|teaser/i.test(item.title))
    .filter(item => !source.rss || source.index || new URL(item.url).hostname === new URL(source.url).hostname)
    .filter(item => source.id !== 'skysports' || /^\/(?:golf|rugby-union|rugby-league|cricket|boxing|darts|nfl|netball|racing)\//.test(new URL(item.url).pathname))
    .slice(0, source.id === 'nba' ? 10 : 6);
  if (!initial.length) throw new Error('未解析到条目，来源可能已调整');
  const sportByPath = {golf:'高尔夫','rugby-union':'橄榄球','rugby-league':'橄榄球',cricket:'板球',boxing:'拳击',darts:'飞镖',nfl:'美式橄榄球',netball:'无板篮球',racing:'赛马'};
  const entries = initial.map(item => ({...item,source:source.name,category:source.category,
    platform:source.platform,sport:source.sport || (source.id==='skysports' ? sportByPath[new URL(item.url).pathname.split('/')[1]] : undefined),index:source.index}));
  const netflixCatalog = source.id === 'netflix' && entries.some(raw => !seen(raw))
    ? await fetchText('https://www.netflix.com/tudum/topics/trailer/all',8_000_000,5500).catch(() => '') : '';
  return Promise.all(entries.map(raw => {
    if (seen(raw)) return raw;
    if (source.index || source.id === 'disney') return officialDetail(raw,source,html,netflixCatalog);
    return article(raw).catch(() => raw);
  }));
}
