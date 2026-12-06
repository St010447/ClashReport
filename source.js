/* Public ClashKing requests run directly in the visitor's browser. */
const clanTag='#9092U0LL';
const cacheKey='clash-report-pages-v3-'+clanTag;
const cacheLifetime=10*60*1000;
const apiBase='https://api.clashk.ing/v2/';
function gameTime(raw){
  return new Date(String(raw).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/,'$1-$2-$3T$4:$5:$6'));
}
function eventDay(raw){
  return new Date(gameTime(raw).getTime()+28800000).toISOString().slice(0,10);
}
async function request(route){
  const response=await fetch(apiBase+route,{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('ClashKing HTTP '+response.status);
  return response.json();
}
function readCache(){
  try {
    const saved=JSON.parse(localStorage.getItem(cacheKey));
    return saved?.version===3 && saved.tag===clanTag?saved:null;
  }catch{return null;}
}
async function fetchReport(onProgress){
  const encoded=encodeURIComponent(clanTag);
  const clan=await request('clan/'+encoded+'/cached');
  const roster=clan.members??clan.memberList;
  if(!Array.isArray(roster))throw Error('成員名單格式異常');
  const start=new Date();
  start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-11);start.setUTCHours(0,0,0,0);
  const report={version:3,live:true,tag:clanTag,name:clan.name,
    members:Object.fromEntries(roster.map(m=>[m.tag,m.name])),
    townHalls:Object.fromEntries(roster.map(m=>[m.tag,m.townHallLevel])),
    events:[],historyStart:start.toISOString().slice(0,10),warnings:['首都突襲、部落競賽尚未連接資料。']};
  const events=new Map();
  let before=null,pages=0;
  while(true){
    const query=new URLSearchParams({limit:'100','time[after]':start.toISOString()});
    if(before)query.set('time[before]',before);
    const {items}=await request('clan/'+encoded+'/wars?'+query);
    if(!Array.isArray(items))throw Error('戰績格式異常');
    pages++;
    for(const war of items){
      if(war.state!=='warEnded')continue;
      const own=war.clan?.tag===clanTag?war.clan:war.opponent?.tag===clanTag?war.opponent:null;
      if(!own)continue;
      const enemy=own===war.clan?war.opponent:war.clan;
      const opponents=new Map(enemy.members.map(m=>[m.tag,m]));
      const day=eventDay(war.endTime);
      for(const member of own.members){
        if(!Object.hasOwn(report.members,member.tag))continue;
        for(const hit of member.attacks??[]){
          const target=opponents.get(hit.defenderTag);
          if(!target)continue;
          events.set(['war',war.endTime,own.tag,member.tag,hit.order].join('/'),{
            player:member.tag,day,kind:'war',value:hit.stars,destructionPercentage:hit.destructionPercentage,
            opponentName:target.name,opponentClan:enemy.name,
            attackerTownhall:member.townhallLevel,defenderTownhall:target.townhallLevel,
            defenderMapPosition:target.mapPosition,warSize:war.teamSize});
        }
        const hit=member.bestOpponentAttack;
        const attacker=hit?opponents.get(hit.attackerTag):null;
        if(attacker)events.set(['defense',war.endTime,member.tag].join('/'),{
          player:member.tag,day,kind:'defense',value:3-hit.stars,destructionPercentage:hit.destructionPercentage,
          opponentName:attacker.name,opponentClan:enemy.name,
          opponentTownhall:attacker.townhallLevel,opponentMapPosition:attacker.mapPosition,warSize:war.teamSize});
      }
    }
    onProgress('已讀取 '+pages+' 頁戰績、'+events.size+' 筆進攻與防守紀錄…');
    if(items.length<100)break;
    const oldest=Math.min(...items.map(w=>gameTime(w.endTime).getTime()));
    if(!Number.isFinite(oldest))throw Error('歷史日期異常');
    const cursor=new Date(oldest).toISOString();
    if(before&&cursor>=before)throw Error('API 分頁未前進，請稍後重試');
    if(oldest<=start.getTime())break;
    before=cursor;
  }
  report.events=[...events.values()];
  report.updated=new Date().toISOString();
  try{localStorage.setItem(cacheKey,JSON.stringify(report));}
  catch{report.warnings.push('此瀏覽器無法保存快取，下次開啟會重新下載。');}
  return report;
}
