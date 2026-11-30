export const accountGroups = [
  {name:'球星',category:'social',handles:['carlitosalcarazz','janniksin','arynasabalenka','kingjames','stephencurry30','leomessi','cristiano','lewishamilton','cocogauff','maxverstappen1']},
  {name:'赛事、联盟与俱乐部',category:'sports',handles:['nba','wnba','nfl','mlb','nhl','f1','fifaworldcup','championsleague','premierleague','atptour','wta','wimbledon','ufc','olympics','pgatour','worldathletics','fiba','realmadrid','lakers','bwf.official']},
  {name:'流媒体平台',category:'trailers',handles:['netflix','primevideo','disneyplus','appletv','hbomax','hulu','paramountplus','peacock']},
  {name:'影视厂牌与大 IP',category:'trailers',handles:['marvelstudios','starwars','pixar','disneyanimation','dcofficial','20thcenturystudios','dreamworks','universalpictures','sonypictures','paramountpics','a24','harrypotter','disney','wbpictures']}
];
export const defaultAccounts = accountGroups.flatMap(group => group.handles);
export const accountLimit = 60;
const platforms = {netflix:'Netflix',primevideo:'Prime Video',disneyplus:'Disney+',appletv:'Apple TV',hbomax:'HBO Max',hulu:'Hulu',paramountplus:'Paramount+',peacock:'Peacock',marvelstudios:'Marvel Studios',starwars:'Star Wars',pixar:'Pixar',disneyanimation:'Disney Animation',dcofficial:'DC',dreamworks:'DreamWorks',a24:'A24',harrypotter:'Harry Potter',sonypictures:'Sony Pictures',disney:'Disney',wbpictures:'Warner Bros.',universalpictures:'Universal Pictures',paramountpics:'Paramount Pictures','20thcenturystudios':'20th Century Studios'};
const sports = {
  nba:'篮球',wnba:'篮球',nfl:'美式橄榄球',mlb:'棒球',nhl:'冰球',f1:'F1',fifaworldcup:'足球',championsleague:'足球',premierleague:'足球',
  atptour:'网球',wta:'网球',wimbledon:'网球',ufc:'综合格斗',olympics:'奥运',pgatour:'高尔夫',worldathletics:'田径',fiba:'篮球',realmadrid:'足球',lakers:'篮球','bwf.official':'羽毛球'
};

export function accountPost(raw, handle) {
  const group = accountGroups.find(candidate => candidate.handles.includes(handle));
  if (!group) return raw;
  if (group.category === 'trailers' && !/\b(trailer|teaser|first look|coming (?:soon|to)|premier(?:e|es|ing)|sneak peek|stream(?:ing|s) (?:on|now)|in theaters|in theatres)\b|预告|首映|定档|上线|先导/i.test(raw.summary || '')) return null;
  return {...raw,category:group.category,platform:platforms[handle],sport:sports[handle]};
}
