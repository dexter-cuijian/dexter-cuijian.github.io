const externalUrl = /(?:https?:\/\/|www\.|(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|io|co|tv|cn)\/)[^\s<>()\[\]，。；、！？“”]+/giu;
const promotion = /^(?:\s*[-*•>]+\s*)?(?:(?:download|install|get|open) (?:the\s+|our\s+)?[^.!?]{0,48}\bapp\b|sign up|subscribe|follow us|click here|tap here|check out (?:how|the|more)|learn more (?:here|about)|for (?:more (?:news|information|details)|the latest)|watch (?:now|here)|read more|related (?:news|articles)|recommended (?:for you|reading)|continue reading|下载|安装|打开.{0,22}(?:应用程序|应用|App)|订阅|点击|扫码|扫描二维码|关注(?:我们|官方|公众号)|了解更多|阅读更多|推荐阅读|相关推荐|更多(?:精彩|资讯)|前往.{0,30}(?:观看|查看|了解))/i;

export function publicationCopy(value) {
  return String(value ?? '').split('\n').map(line => {
    const text = line.trim().replace(/\[([^\]\n]+)\]\((?:https?:\/\/|www\.)[^)\n]+\)/gi,'$1')
      .replace(externalUrl,'').replace(/[ \t]+$/g,'');
    return (text.match(/[^。！？!?]+[。！？!?]*/g) || [])
      .map(fragment => fragment.split(/(?<=[.?!])\s+(?=[A-Za-z])/)
        .filter(sentence => !promotion.test(sentence.trim())).join(' '))
      .join('').trim();
  }).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}

export function topicPreview(value) {
  const first = publicationCopy(value).split('\n').find(Boolean) || '';
  const end = first.search(/[。！？!?]/);
  return end >= 0 && end < 85 ? first.slice(0,end+1) : first;
}
