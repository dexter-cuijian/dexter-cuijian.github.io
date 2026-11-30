import {accountGroups,accountLimit,defaultAccounts} from './accounts.mjs';
import {publicationCopy} from './copy.mjs';

const liveCollector = 'https://dexter-topic-desk-collector.tensor-auto-3840.chatgpt.site/collect';
const remote = 'https://raw.githubusercontent.com/dexter-cuijian/dexter-cuijian.github.io/topic-desk-feed/catalog.json';
const periods = new Set(['7','30','forever']);
const states = new Set(['inbox','shortlist','archived']);
const database = new Promise((resolve,reject)=>{
  const req = indexedDB.open('xiaohongshu-topic-desk',1);
  req.onupgradeneeded = ()=>{
    req.result.createObjectStore('desk');
    req.result.createObjectStore('media');
  };
  req.onsuccess = ()=>resolve(req.result);
  req.onerror = ()=>reject(req.error);
});
const blobUrls = new Map();
const empty = ()=>({items:{},seen:{},reports:[],lastRun:'',retention:'30',accounts:defaultAccounts});
const safeLink = value=>{
  try {
    const url = new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : '';
  } catch {return '';}
};

export function applyRetention(state,now=Date.now()) {
  if (state.retention==='forever') return [];
  const cutoff = now-Number(state.retention)*86400000;
  const expired = [];
  for(const [id,item] of Object.entries(state.items)){
    if (Date.parse(state.seen[id]||item.created)>=cutoff) continue;
    expired.push(...item.assets.filter(asset=>asset.blob).map(asset=>asset.blob));
    delete state.items[id];
  }
  return expired;
}

async function update(change) {
  const db = await database;
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(['desk','media'],'readwrite');
    const desk = tx.objectStore('desk');
    const media = tx.objectStore('media');
    const req = desk.get('state');
    let response;
    let error;
    req.onsuccess = ()=>{
      try {
        const state = req.result||empty();
        response=change(state,media);
        for(const key of applyRetention(state)) {
          media.delete(key);
          if (blobUrls.has(key)) URL.revokeObjectURL(blobUrls.get(key));
          blobUrls.delete(key);
        }
        desk.put(state,'state');
      } catch(problem){error=problem;tx.abort();}
    };
    tx.oncomplete=()=>resolve(response);
    tx.onabort=()=>reject(error||tx.error);
  });
}

async function readMedia(key) {
  if (blobUrls.has(key)) return blobUrls.get(key);
  const db = await database;
  const file = await new Promise((resolve,reject)=>{
    const req = db.transaction('media').objectStore('media').get(key);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  if (!file) return '';
  if (!blobUrls.has(key)) blobUrls.set(key,URL.createObjectURL(file));
  return blobUrls.get(key);
}

function mergeCatalog(state,catalog) {
  const now=new Date().toISOString();
  const active=state.retention==='forever'?0:Date.now()-Number(state.retention)*86400000;
  let added=0;
  for(const item of catalog.items) {
    if(!/^[a-f0-9]{24}$/.test(item.id)||!['sports','social','trailers'].includes(item.category)||!safeLink(item.url)) continue;
    if(item.account && !state.accounts.includes(item.account)) continue;
    const first=state.seen[item.id]||now;
    if (Date.parse(first)<active) continue;
    state.seen[item.id]=first;
    const assets=(item.assets||[]).filter(asset=>['image','video'].includes(asset.kind)&&safeLink(asset.url))
      .map(asset=>({kind:asset.kind,url:safeLink(asset.url),label:asset.label}));
    const entry={...item,url:safeLink(item.url),detailUrl:safeLink(item.detailUrl),video:safeLink(item.video),socialLink:safeLink(item.socialLink),assets};
    const old=state.items[item.id];
    if (!old) {
      state.items[item.id]={...entry,status:'inbox'};
      added++;
    } else if (old.method==='待补素材' && item.body && !old.edited) {
      state.items[item.id]={...entry,status:old.status,assets:[...entry.assets,...old.assets.filter(asset=>asset.blob)]};
    }
  }
  state.lastRun=catalog.lastRun;
  state.reports=catalog.reports;
  state.added=added;
  return added;
}

async function fetchCatalog() {
  const onsite=new URL('./catalog.json',import.meta.url);
  const candidates=[remote,onsite];
  for (const url of candidates) {
    try {
      const res=await fetch(url,{signal:AbortSignal.timeout(5000),cache:'no-store'});
      if(!res.ok)continue;
      const data=await res.json();
      if(Array.isArray(data.items)&&data.items.length&&Array.isArray(data.reports)&&Number.isFinite(Date.parse(data.lastRun))) return data;
    } catch { /* use the Pages snapshot if the feed branch is unavailable */ }
  }
  throw new Error('暂时无法连接在线资讯，请稍后重试。');
}

let initialized;
export async function onlineState() {
  initialized ||= (async()=>{
    const loaded=await update(state=>Boolean(state.lastRun));
    if (!loaded) {
      const catalog=await fetchCatalog();
      await update(state=>{mergeCatalog(state,catalog);});
    }
  })().catch(error=>{initialized=undefined;throw error;});
  await initialized;
  const state=await update(state=>state);
  const items=await Promise.all(Object.values(state.items).map(readItem));
  return {...state,items,accountGroups,accountLimit,collecting:false};
}

async function readItem(item) {
  const assets=await Promise.all(item.assets.map(async asset=>asset.blob
    ? {...asset,local:true,url:await readMedia(asset.blob)} : asset));
  return {...item,assets:assets.filter(asset=>asset.url)};
}

async function updateItem(id,callback) {
  const changed=await update((state,media)=>{
    const item=state.items[id];
    if (!item) throw new Error('这条选题已过期或不存在');
    callback(item,media);
    return item;
  });
  return readItem(changed);
}

export async function onlineRequest(path,method='GET',value={}) {
  if (path==='state') return onlineState();
  if (path==='collect') {
    const response=await fetch(liveCollector,{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(90000)})
      .catch(error=>{throw new Error(error.name==='TimeoutError'?'在线采集超时，请稍后重试。':'无法连接在线采集服务，请稍后重试。');});
    const feed=await response.json().catch(()=>null);
    if (!response.ok) throw new Error(feed?.error || '在线采集失败，请稍后重试。');
    if (!Array.isArray(feed?.items) || !feed.items.length || !Array.isArray(feed.reports) || !Number.isFinite(Date.parse(feed.lastRun))) {
      throw new Error('在线采集未返回有效结果。');
    }
    return update(state=>({added:mergeCatalog(state,feed),lastRun:feed.lastRun,successful:feed.reports.filter(report=>report.state==='ok').length}));
  }
  if (path==='retention') {
    if (!periods.has(value.retention)) throw new Error('保留期只能选 7 天、30 天或一直保留。');
    return update(state=>{state.retention=value.retention;});
  }
  if (path==='accounts') {
    const accounts=[...new Set(value.accounts)].map(name=>name.toLowerCase().replace(/^@/,''));
    if(accounts.length>accountLimit||accounts.some(account=>!/^[a-z0-9_.]{1,30}$/.test(account))) throw new Error('请填写有效的 Instagram 用户名');
    return update(state=>{state.accounts=accounts;return {accounts};});
  }
  if (path==='instagram') {
    const urls=[...new Set(value.url.trim().split(/\s+/))].map(text=>{
      const url=safeLink(text);
      const parsed=url?new URL(url):null;
      const post=parsed?.pathname.match(/^\/(p|reel|tv)\/([\w-]{4,30})\/?$/);
      if (!post || !['instagram.com','www.instagram.com'].includes(parsed.hostname)) throw new Error('请填写 Instagram 帖子或 Reel 链接');
      return {id:'ig-'+post[2],url:'https://www.instagram.com/'+post[1]+'/'+post[2]+'/'};
    });
    if (!urls.length||urls.length>8) throw new Error('一次可导入 1 至 8 条链接');
    const caption=publicationCopy(value.caption);
    if(caption && urls.length>1) throw new Error('填写配文时请一次导入一条链接');
    return update(state=>{
      const now=new Date().toISOString();
      for(const {id,url} of urls){
        if(state.items[id])continue;
        state.seen[id]=now;
        state.items[id]={id,url,created:now,category:'social',source:'Instagram',status:'inbox',assets:[],
          title:caption.split('\n')[0].slice(0,20)||'Instagram 原帖',body:caption,summary:caption,
          tags:'#Instagram #球星动态',method:caption?'待校对':'待补素材'};
      }
      return {id:urls[0].id,message:'已保存原帖链接，可补写正文并添加素材。'};
    });
  }
  const action=path.match(/^items\/([\w-]+)(?:\/(rewrite|attach))?$/);
  if(action&&method==='PATCH') return updateItem(action[1],item=>{
    if(states.has(value.status)) item.status=value.status;
    for(const key of ['title','body','tags']) if(typeof value[key]==='string') item[key]=publicationCopy(value[key]);
    item.edited=true;
  });
  if(action?.[2]==='rewrite') return updateItem(action[1],item=>{
    const caption=publicationCopy(value.caption);
    if(!caption)throw new Error('请先填写要用于文案的事实或原帖配文');
    item.body=caption;
    item.summary=caption;
    item.method='待校对';
    item.edited=true;
  });
  if(action?.[2]==='attach') {
    const file=value;
    if(file.size>80*1024*1024 || !/^(?:image\/(?:png|jpeg|webp|gif|avif)|video\/(?:mp4|webm|quicktime))$/.test(file.type)) throw new Error('请选择 80 MB 以内的图片或视频');
    return updateItem(action[1],(item,media)=>{
      const key=crypto.randomUUID();
      media.put(file,key);
      item.assets.push({blob:key,kind:file.type.split('/')[0],label:file.name});
    });
  }
  throw new Error('线上模式暂不支持此操作');
}
