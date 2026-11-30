import {readFile,writeFile} from 'node:fs/promises';
import {accountPost,defaultAccounts} from '../../topic-desk/accounts.mjs';
import {hasDraftMaterial,keyFor} from './core.mjs';
import {generateDraft} from './drafts.mjs';
import {gallery} from './instagram.mjs';
import {fetchSource,sources} from './sources.mjs';

const output = process.argv[2];
if (!output) throw new Error('A catalog output path is required.');
const previous = process.argv[3] ? JSON.parse(await readFile(process.argv[3],'utf8')) : {items:[]};
const items = new Map(previous.items.map(item=>[item.id,item]));
const now = new Date().toISOString();

async function collectSource(name,fetchItems) {
  try {
    const rawItems = await fetchItems();
    let added = 0;
    for (let start=0;start<rawItems.length;start+=5) {
      await Promise.all(rawItems.slice(start,start+5).map(async raw => {
        const id = keyFor(raw);
        const existing = items.get(id);
        if (existing && (existing.method !== '待补素材' || !hasDraftMaterial(raw))) return;
        const draft = await generateDraft(raw);
        const {image,assets:sourceAssets,...source} = raw;
        const assets = [...(sourceAssets||[])];
        if (image && !assets.some(asset=>asset.url===image)) assets.unshift({kind:'image',url:image});
        if (!items.has(id)) added++;
        items.set(id,{...source,...draft,id,category:raw.category,originalTitle:raw.title,
          created:existing?.created || now,assets});
      }));
    }
    return {name,state:'ok',count:rawItems.length,added};
  } catch (error) {
    return {name,state:'failed',message:error.name==='TimeoutError'?'来源连接超时':'本轮来源未返回内容'};
  }
}

async function publicInstagram() {
  const response = await fetch('https://www.instagram.com/robots.txt',{signal:AbortSignal.timeout(7000)});
  await response.body?.cancel();
  const posts=[];
  let reachable=0;
  for(let i=0;i<defaultAccounts.length;i+=8){
    const results=await Promise.allSettled(defaultAccounts.slice(i,i+8).map(async account=>{
      const items=await gallery('https://www.instagram.com/'+account+'/posts/');
      return items.map(item=>accountPost({...item,account},account)).filter(Boolean);
    }));
    for(const result of results) if(result.status==='fulfilled'){
      reachable++;
      posts.push(...result.value);
    }
    if(i>=8 && !reachable) throw new Error('Instagram public accounts unavailable');
  }
  return posts;
}

const reports = await Promise.all([
  ...sources.map(source=>collectSource(source.name,()=>fetchSource(source,raw=>{
    const existing = items.get(keyFor(raw));
    return existing && existing.method !== '待补素材';
  }))),
  process.env.DESK_SKIP_INSTAGRAM === '1'
    ? {name:'Instagram 关注账号',state:'failed',message:'等待云端采集'}
    : collectSource('Instagram 关注账号',publicInstagram)
]);
const keepAfter=Date.now()-30*86400000;
const feed = [...items.values()].filter(item=>Date.parse(item.created)>=keepAfter).sort((a,b)=>(b.published || b.created).localeCompare(a.published || a.created)).slice(0,320);
if (!feed.length || !reports.some(report=>report.state==='ok')) throw new Error('No source returned content.');
await writeFile(output,JSON.stringify({items:feed,reports,lastRun:now})+'\n');
console.log(JSON.stringify({items:feed.length,reports},null,2));
