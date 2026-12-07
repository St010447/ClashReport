/* Public ClashKing requests run directly in the visitor's browser. */
const clanTag='#9092U0LL';
const cacheKey='clash-report-pages-v17-'+clanTag;
const cacheLifetime=10*60*1000;
const apiBase='https://api.clashk.ing/v2/';
function gameTime(raw){
  return new Date(String(raw).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/,'$1-$2-$3T$4:$5:$6'));
}
function eventDay(raw){
  return new Date(gameTime(raw).getTime()+28800000).toISOString().slice(0,10);
}
function rankedAttackPoints(stars,damage){
  if(!Number.isInteger(stars)||stars<0||stars>3)return null;
  if(stars===3)return 40;
  if(!Number.isFinite(damage)||damage<0||damage>100)return null;
  if(stars===2)return 16+Math.min(16,Math.max(0,Math.floor((damage-50)/3)));
  if(stars===1)return 5+Math.min(10,Math.max(0,Math.floor((damage-1)/9)));
  return Math.min(4,Math.floor(damage/10));
}
function settleWarDefense(members,incoming){
  const results=new Map();
  const unhit=[];
  for(const member of members){
    const hits=incoming.get(member.tag)??[];
    const best=member.bestOpponentAttack??(
      member.opponentAttacks===hits.length
        ?hits.slice().sort((a,b)=>b.hit.stars-a.hit.stars||b.hit.destructionPercentage-a.hit.destructionPercentage)[0]?.hit
        :null);
    if(best){
      const attack=rankedAttackPoints(best.stars,best.destructionPercentage);
      results.set(member.tag,{best,points:attack===null?null:best.stars===0?40:40-attack});
    }else if(member.opponentAttacks===0&&!hits.length)unhit.push(member.tag);
  }
  const scored=[...results.values()].filter(result=>result.points!==null);
  if(scored.length){
    const average=Math.round(scored.reduce((sum,result)=>sum+result.points,0)/scored.length);
    for(const tag of unhit)results.set(tag,{best:null,points:average});
  }
  return results;
}
async function request(route,optional=false){
  const response=await fetch(new URL(route,apiBase),{signal:AbortSignal.timeout(20000)});
  if(optional&&response.status===404)return null;
  if(!response.ok)throw Error('ClashKing HTTP '+response.status);
  return response.json();
}
function readCache(){
  try {
    const saved=JSON.parse(localStorage.getItem(cacheKey));
    return saved?.version===17 && saved.tag===clanTag?saved:null;
  }catch{return null;}
}
function isCwlWar(war){
  return String(war.type??war.warType??'').toLowerCase()==='cwl'||Boolean(war.tag&&war.tag!=='#0')||/^\d{4}-\d{2}$/.test(war.season??'');
}
function ownWarSide(war){
  return [war.clan,war.opponent].find(side=>side?.tag===clanTag);
}
function seasonMonth(season){
  return /^\d{4}-\d{2}(?:-\d{2})?$/.test(season??'')?season.slice(0,7):null;
}
async function fetchActiveCwlWar(encoded){
  const pointer=await request('war/'+encoded+'/basic',true);
  if(pointer?.type!=='cwl'||!(gameTime(pointer.endTime).getTime()>Date.now()))return null;
  return request('war/'+encoded+'/previous/'+encodeURIComponent(pointer.endTime),true);
}
function liveCwlLineups(wars){
  return wars.flatMap(war=>{
    if(!['preparation','inWar'].includes(war.state))return [];
    const expires=gameTime(war.endTime).getTime();
    const members=ownWarSide(war)?.members;
    return expires>Date.now()&&Array.isArray(members)?[{tags:members.map(m=>m.tag),expires}]:[];
  });
}
async function fetchReport(onProgress){
  const encoded=encodeURIComponent(clanTag);
  const clan=await request('clan/'+encoded+'/cached');
  const roster=clan.members??clan.memberList;
  if(!Array.isArray(roster))throw Error('成員名單格式異常');
  const start=new Date();
  start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-11);start.setUTCHours(0,0,0,0);
  const currentSeason=eventDay(new Date().toISOString()).slice(0,7);
  const report={version:17,live:true,tag:clanTag,name:clan.name,
    members:Object.fromEntries(roster.map(m=>[m.tag,m.name])),
    townHalls:Object.fromEntries(roster.map(m=>[m.tag,m.townHallLevel])),
    events:[],historyStart:start.toISOString().slice(0,10),warnings:['首都突襲、部落競賽尚未連接資料。']};
  const events=new Map(), activeWars=[];
  const regularWars=new Map();
  const currentGroup=request('cwl/'+encoded+'/group?season='+currentSeason,true)
    .catch(()=>{report.warnings.push('目前無法查詢 CWL 即時名單。');return null;});
  const currentWar=fetchActiveCwlWar(encoded).catch(()=>null);
  let before=null,pages=0;
  while(true){
    const query=new URLSearchParams({limit:'100','time[after]':start.toISOString()});
    if(before)query.set('time[before]',before);
    const {items}=await request('clan/'+encoded+'/wars?'+query);
    if(!Array.isArray(items))throw Error('戰績格式異常');
    pages++;
    const group=pages===1?await currentGroup:null;
    const rounds=(group?.rounds??[]).flatMap(round=>round.warTags??[])
      .filter(war=>war&&typeof war==='object'&&ownWarSide(war))
      .map(war=>({...war,type:'cwl',season:group.season}));
    for(const war of [...items,...rounds]){
      const cwl=isCwlWar(war);
      if(cwl)activeWars.push(war);
      if(war.state!=='warEnded')continue;
      const own=ownWarSide(war);
      if(!own)continue;
      const enemy=own===war.clan?war.opponent:war.clan;
      const opponents=new Map(enemy.members.map(m=>[m.tag,m]));
      const incoming=new Map();
      for(const attacker of enemy.members){
        for(const hit of attacker.attacks??[]){
          if(!incoming.has(hit.defenderTag))incoming.set(hit.defenderTag,[]);
          incoming.get(hit.defenderTag).push({hit,attacker});
        }
      }
      const defenseResults=settleWarDefense(own.members,incoming);
      const day=eventDay(war.endTime);
      const warId=gameTime(war.endTime).getTime();
      if(!cwl)regularWars.set(warId,{day,members:own.members.map(member=>member.tag)});
      const season=cwl?(seasonMonth(war.season)||eventDay(war.startTime||war.endTime).slice(0,7)):null;
      const previousStars=new Map();
      const addedStars=new Map();
      const teamHits=own.members.flatMap(member=>member.attacks??[]);
      const orders=new Set(teamHits.map(hit=>hit.order));
      const completeOrder=orders.size===teamHits.length&&
        teamHits.every(hit=>Number.isInteger(hit.order)&&hit.order>0&&Number.isInteger(hit.stars)&&hit.stars>=0&&hit.stars<=3&&hit.defenderTag)&&
        (!Number.isInteger(own.attacks)||own.attacks===teamHits.length);
      if(completeOrder){
        for(const hit of teamHits.sort((a,b)=>a.order-b.order)){
          const prior=previousStars.get(hit.defenderTag)??0;
          addedStars.set(hit,Math.max(0,hit.stars-prior));
          previousStars.set(hit.defenderTag,Math.max(prior,hit.stars));
        }
      }
      for(const member of own.members){
        if(!Object.hasOwn(report.members,member.tag))continue;
        if(cwl&&(member.attacks==null||Array.isArray(member.attacks)&&member.attacks.length===0)){
          events.set(['missedAttack',war.endTime,member.tag].join('/'),{
            player:member.tag,day,season,kind:'missedAttack',opponentClan:enemy.name,ownTownHall:member.townhallLevel
          });
        }
        for(const hit of member.attacks??[]){
          const target=opponents.get(hit.defenderTag);
          if(!target)continue;
          events.set(['war',war.endTime,own.tag,member.tag,hit.order].join('/'),{
            player:member.tag,day,season,warId,kind:'war',value:hit.stars,destructionPercentage:hit.destructionPercentage,
            opponentName:target.name,opponentClan:enemy.name,
            addedStars:addedStars.get(hit),defenderTownhall:target.townhallLevel,ownTownHall:member.townhallLevel,
            defenderMapPosition:target.mapPosition,warSize:war.teamSize});
        }
        const result=defenseResults.get(member.tag);
        if(!result)continue;
        const {best,points}=result;
        const attacker=best?opponents.get(best.attackerTag):null;
        const hits=incoming.get(member.tag)??[];
        const index=hits.slice().sort((a,b)=>a.hit.order-b.hit.order).findIndex(({hit})=>hit.order===best?.order);
        events.set(['defense',warId,member.tag].join('/'),{
          player:member.tag,day,season,warId,kind:'defense',value:best?3-best.stars:null,
          destructionPercentage:best?.destructionPercentage,points,unhit:!best,ownTownHall:member.townhallLevel,
          defenseNumber:index>=0&&hits.length===member.opponentAttacks?index+1:null,
          defenseCount:member.opponentAttacks,opponentName:attacker?.name,opponentClan:enemy.name,
          opponentTownhall:attacker?.townhallLevel,opponentMapPosition:attacker?.mapPosition,warSize:war.teamSize
        });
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
  const liveWar=await currentWar;
  if(liveWar)activeWars.push(liveWar);
  report.cwlLineups=liveCwlLineups(activeWars);
  report.events=[...events.values()];
  report.regularWarRosters=[...regularWars.values()];
  report.regularWarDays=report.regularWarRosters.map(war=>war.day);
  report.updated=new Date().toISOString();
  try{localStorage.setItem(cacheKey,JSON.stringify(report));}
  catch{report.warnings.push('此瀏覽器無法保存快取，下次開啟會重新下載。');}
  return report;
}
