const el = id => document.getElementById(id);
const dayMs = 86400000;
const iso = date => date.toISOString().slice(0,10);
const now = new Date(iso(new Date(Date.now()+8*3600000))+'T00:00:00Z');
let mode='days30', offset=0, data;
const warPeriodModes=['days30','week','month','year'];
let category='war';
let warReport='overview';
let cwlOffset=0;
const isCwlReport=()=>warReport==='cwl';
const sorting={war:[{key:'contribution',direction:-1}],raid:[{key:'raid',direction:-1}],games:[{key:'games',direction:-1}]};
const pointSorting={attack:[],defense:[]};
const pointSortKeys=['stars','percent','name','rank','townHall','points'];
let activePointRow=null;


const columnKeys={war:['name','townHall','attacks','war','triples','defenseTriples','attackPoints','defensePoints','contribution','pointsRank'],raid:['name','raid'],games:['name','games']};
const labels={name:'成員',townHall:'大本營',attacks:'攻擊次數',war:'攻擊戰星',attackPoints:'進攻積分',defensePoints:'防守積分',contribution:'總積分',pointsRank:'積分排名',triples:'平均進攻',defenseTriples:'平均防守',raid:'掠奪首都金幣',games:'競賽積分'};
function changeSort(key,add){
  const existing=sorting[category].find(rule=>rule.key===key);
  const direction=existing ? -existing.direction : key==='name'?1:-1;
  if(add){
    if(existing)existing.direction=direction;
    else sorting[category].push({key,direction});
  } else sorting[category]=[{key,direction}];
  render();
}
function sortValue(row,key){
  if(key==='contribution')return hasPointRecord(row)?contribution(row):null;
  if(key==='attackPoints')return row.scoredAttacks?row.attackPoints:null;
  if(key==='defensePoints')return row.scoredDefenses?row.defensePoints:null;
  if(key==='triples')return row.attacks?row.war/row.attacks:null;
  if(key==='defenseTriples')return row.defenses?row.defense/row.defenses:null;
  if(key==='attacks')return row.attacks||null;
  return row[key];
}
function compareRows(a,b){
  for(const {key,direction} of sorting[category]){
    const av=sortValue(a,key),bv=sortValue(b,key);
    if(av==null && bv==null)continue;
    if(av==null)return 1;
    if(bv==null)return -1;
    const difference=typeof av==='string'?av.localeCompare(bv,'zh-TW'):av-bv;
    if(difference)return difference*direction;
  }
  return a.name.localeCompare(b.name,'zh-TW')||a.tag.localeCompare(b.tag);
}
const views={
  war:{title:'部落戰表現',columns:['大本營','攻擊次數','攻擊戰星','平均進攻','平均防守','進攻積分','防守積分','總積分','積分排名'],values:r=>[townHallCell(r.townHall),warMetricCell(r.attacks||null,'attempts'),warStarsCell(r.war),averageStars(r.war,r.attacks,'attack'),averageStars(r.defense,r.defenses,'defense'),warMetricCell(r.scoredAttacks?r.attackPoints:null,'attack'),warMetricCell(r.scoredDefenses?r.defensePoints:null,'defense'),contributionCell(r),r.pointsRank?'#'+r.pointsRank:'—'],note:'積分排名包含本期有可計分紀錄的成員，同分依有效進攻次數、玩家標籤排列。有可計分進攻或防守紀錄者依總積分列入前 15 位 CWL 候選。缺少計分所需戰績時，以未計分表示。一般部落戰與 CWL 分開統計。進攻與防守回補近 12 個曆月的已收錄紀錄，較早月份可能不完整。'},
  raid:{title:'首都突襲成員明細',columns:['掠奪首都金幣'],values:r=>[fmt(r.raid)],note:'依突襲週末結束日統計。'},
  games:{title:'部落競賽成員明細',columns:['競賽積分'],values:r=>[fmt(r.games)],note:'依本期已記錄的積分增量統計。'}
};
function bounds() {
  const y=now.getUTCFullYear(), m=now.getUTCMonth();
  if(isCwlReport())return [new Date(Date.UTC(y,m+cwlOffset,1)),new Date(Date.UTC(y,m+cwlOffset+1,1))];
  if(mode==='year')return [new Date(Date.UTC(y+offset,0,1)),new Date(Date.UTC(y+offset+1,0,1))];
  if(mode==='days30'){
    const end=now.getTime()+dayMs+offset*30*dayMs;
    return [new Date(end-30*dayMs),new Date(end)];
  }
  if(mode==='month') return [new Date(Date.UTC(y,m+offset,1)), new Date(Date.UTC(y,m+offset+1,1))];
  const monday = now.getTime() - ((now.getUTCDay()+6)%7)*dayMs + offset*7*dayMs;
  return [new Date(monday),new Date(monday+7*dayMs)];
}
function node(tag,content){const n=document.createElement(tag);n.textContent=content;return n;}
function labelTableCells(body,headings){
  for(const row of body.rows){
    for(const [index,cell] of Array.from(row.cells).entries()){
      if(headings[index])cell.title=headings[index];
    }
  }
}
const warIconPaths={
  attempts:'M3 3h4l13 13-4 4L3 7z M21 3h-4l-5 5 M21 3v4l-5 5 M3 21l5-5 M5 14l5 5 M14 14l5 5 M18 18l3 3',
  attack:'M4 20l5-5 M7 13l4 4 M9 15L20 4h-5L7 12',
  defense:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z'
};
function warMetricCell(value,type){
  if(value==null)return fmt(value);
  const cell=node('span','');
  cell.className='war-metric war-metric-'+type;
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(ns,'path');
  path.setAttribute('d',warIconPaths[type]);
  icon.append(path);
  cell.append(icon,node('span',fmt(value)));
  return cell;
}
function warStarsCell(value){
  if(value==null)return '—';
  const cell=node('span','');
  cell.className='war-stars';
  const icon=node('span','★');
  icon.className='war-star-icon';
  icon.setAttribute('aria-hidden','true');
  cell.append(icon,node('span',fmt(value)));
  return cell;
}
function townHallCell(level){
  if(!Number.isInteger(level)||level<1)return '—';
  const cell=node('div','');
  cell.className='town-hall';
  const icon=document.createElement('img');
  icon.src='https://assets.clashk.ing/buildings/home-village/town_hall/level_'+level+'.webp';
  icon.alt='';
  icon.width=28;
  icon.height=26;
  icon.loading='lazy';
  icon.onerror=()=>{icon.hidden=true;};
  icon.className='town-hall-icon';
  icon.setAttribute('aria-hidden','true');
  cell.append(icon,node('small','TH'+level));
  return cell;
}
const fmt = n => n==null?'—':n.toLocaleString('zh-TW');
function attackScore(event){
  return rankedAttackPoints(event.value,event.destructionPercentage);
}
const missedAttackPenalty=30;
function hasPointRecord(r){return r.scoredAttacks||r.scoredDefenses||r.missedAttacks.length;}
function contribution(r){return r.attackPoints+r.defensePoints-r.missedAttacks.length*missedAttackPenalty;}
function contributionCell(r){
  if(!hasPointRecord(r))return '—';
  const button=node('button','');
  button.type='button';
  button.className='contribution';
  button.setAttribute('aria-label',r.name+' 總積分 '+fmt(contribution(r))+'，查看計分明細');
  button.append(node('b',fmt(contribution(r))),node('small',r.scoredAttacks+' 次進攻 / '+r.defenses+' 次受攻'));
  button.onclick=()=>showPointsDialog(r);
  return button;
}
function pointStars(count,label){
  const stars=node('span','');
  stars.className='point-stars';
  stars.setAttribute('aria-label',label+count+' 星');
  const filled=node('span','★'.repeat(count));
  const empty=node('span','☆'.repeat(3-count));
  filled.setAttribute('aria-hidden','true');empty.setAttribute('aria-hidden','true');
  empty.className='point-stars-empty';
  stars.append(filled,empty);
  return stars;
}
function pointTableRow({event,points},attack){
  const tr=document.createElement('tr');
  const stars=attack?event.value:3-event.value;
  const starCell=document.createElement('td');
  if(event.unhit)starCell.textContent='未受攻';
  else starCell.append(pointStars(stars,attack?'獲得':'被取'));
  if(attack)starCell.append(node('small',Number.isInteger(event.addedStars)?'新增 '+event.addedStars+' 星':'新增星數未知'));
  tr.append(starCell);
  const percent=Number.isFinite(event.destructionPercentage)?event.destructionPercentage+'%':'—';
  tr.append(node('td',percent));
  const opponent=node('td','');
  if(attack){
    const opponentHead=document.createElement('div');
    opponentHead.className='point-opponent-head';
    opponentHead.append(node('span',event.opponentName||'對手'));
    if(event.opponentClan){
      const clan=node('span',event.opponentClan);
      clan.className='point-clan-badge';
      opponentHead.append(clan);
    }
    opponent.append(opponentHead);
  }else{
    opponent.append(node('span',event.unhit?(event.opponentClan||'對手部落'):(event.opponentName||'對手')));
    const sequence=node('span',event.defenseNumber==null
      ?'受攻順序未知'
      :'第 '+event.defenseNumber+' 次受攻／共 '+event.defenseCount+' 次');
    sequence.className='defense-sequence';
    if(!event.unhit)opponent.append(sequence);
  }
  opponent.append(node('small',event.day));
  tr.append(opponent);
  const level=attack?event.defenderTownhall:event.opponentTownhall;
  const position=attack?event.defenderMapPosition:event.opponentMapPosition;
  tr.append(node('td',Number.isInteger(position)?'#'+position+' / '+event.warSize:'—'));
  const townHall=node('td',Number.isInteger(level)?'TH'+level:'—');
  if(Number.isInteger(level)&&Number.isInteger(event.ownTownHall)){
    townHall.append(node('small',level===event.ownTownHall?'同本':level>event.ownTownHall?'對高本':'對低本'));
  }
  tr.append(townHall);
  const score=node('td',points===null?'—':fmt(points));
  score.className='point-score';
  tr.append(score);
  return tr;
}
function pointSortValue(entry,type,key){
  const {event,points}=entry;
  if(key==='stars')return event.unhit?null:type==='attack'?event.value:3-event.value;
  if(key==='percent')return Number.isFinite(event.destructionPercentage)?event.destructionPercentage:null;
  if(key==='name')return event.opponentName||null;
  if(key==='rank')return type==='attack'?event.defenderMapPosition:event.opponentMapPosition;
  if(key==='townHall')return type==='attack'?event.defenderTownhall:event.opponentTownhall;
  return points;
}
function comparePointEntries(a,b,type){
  for(const {key,direction} of pointSorting[type]){
    const av=pointSortValue(a,type,key),bv=pointSortValue(b,type,key);
    if(av==null&&bv==null)continue;
    if(av==null)return 1;
    if(bv==null)return -1;
    const difference=typeof av==='string'?av.localeCompare(bv,'zh-TW'):av-bv;
    if(difference)return difference*direction;
  }
  return b.event.day.localeCompare(a.event.day);
}
function renderPointTable(type){
  const allEntries=activePointRow.pointEntries.filter(({event})=>type==='attack'
    ?event.kind==='war':event.kind==='defense');
  const entries=type==='defense'&&!el('show-full-destruction').checked
    ?allEntries.filter(({event})=>event.destructionPercentage!==100):allEntries;
  entries.sort((a,b)=>comparePointEntries(a,b,type));
  const hiddenCount=allEntries.length-entries.length;
  el('points-'+type+'-count').textContent=entries.length+' 次'+(hiddenCount?' · 已隱藏 '+hiddenCount+' 次':'');
  const warIds=[...new Set(activePointRow.pointEntries.map(({event})=>event.warId))].sort((a,b)=>b-a);
  const warColors=new Map(warIds.map((id,index)=>[id,index%2]));
  el('points-'+type+'-rows').replaceChildren(...entries.map(entry=>{
    const row=pointTableRow(entry,type==='attack');
    row.classList.add('point-war-tone-'+warColors.get(entry.event.warId));
    return row;
  }));
  el('points-'+type+'-empty').hidden=entries.length>0;
  if(type==='defense')el('points-defense-empty').textContent=hiddenCount
    ?'目前沒有顯示的防守紀錄，可勾選「顯示摧毀率 100%」查看。':'本期沒有防守紀錄';
  const buttons=document.querySelectorAll('.points-'+type+'-table .point-sort');
  labelTableCells(el('points-'+type+'-rows'),Array.from(buttons,button=>button.dataset.label));
  buttons.forEach((button,index)=>{
    const order=pointSorting[type].findIndex(rule=>rule.key===pointSortKeys[index]);
    const rule=pointSorting[type][order];
    const label=button.dataset.label;
    button.textContent=label+(rule?' '+(rule.direction===1?'▲':'▼')+' '+(order+1):'');
    button.setAttribute('aria-label',label+(rule?'，第 '+(order+1)+' 優先，'+(rule.direction===1?'升冪':'降冪'):'，點選排序'));
    if(rule)button.parentElement.setAttribute('aria-sort',pointSorting[type].length>1?'other':rule.direction===1?'ascending':'descending');
    else button.parentElement.removeAttribute('aria-sort');
  });
}
function changePointSort(type,key,add){
  const existing=pointSorting[type].find(rule=>rule.key===key);
  const direction=existing?-existing.direction:['name','rank'].includes(key)?1:-1;
  if(add){
    if(existing)existing.direction=direction;
    else pointSorting[type].push({key,direction});
  }else pointSorting[type]=[{key,direction}];
  renderPointTable(type);
}
function showPointsDialog(r){
  const dialog=el('points-dialog');
  el('points-title').textContent=r.name+'｜總積分明細';
  el('points-period').textContent=el('range').textContent+(isCwlReport()?' · CWL 賽季':' · 戰爭結束日歸入此期間');
  el('points-attack').textContent=fmt(r.attackPoints);
  el('points-defense').textContent=fmt(r.defensePoints);
  el('points-total').textContent=fmt(contribution(r));
  const penalties=el('points-penalties');
  penalties.hidden=!r.missedAttacks.length;
  el('points-penalty-rows').replaceChildren(...r.missedAttacks
    .slice().sort((a,b)=>b.day.localeCompare(a.day))
    .map(event=>{
      const item=node('li','');
      const detail=node('span',event.day+' · −'+missedAttackPenalty+' 分');
      const clan=node('bdi',event.opponentClan||'對手部落');
      clan.className='point-clan-badge';
      item.append(detail,clan);
      return item;
    }));
  activePointRow=r;
  renderPointTable('attack');
  renderPointTable('defense');
  dialog.showModal();
}
function averageStars(stars,count,type){
  return count?warMetricCell((stars/count).toFixed(2),type):'—';
}
function inWarPeriod(event,cwl,lo,hi){
  return cwl?event.season===lo.slice(0,7):!event.season&&event.day>=lo&&event.day<hi;
}
function collectWarRows(cwl,lo,hi,townHall=null){
  const rows=new Map(Object.entries(data.members).map(([tag,name])=>[tag,{tag,name,townHall:data.townHalls?.[tag]??null,war:null,raid:null,games:null,attacks:0,triples:0,defenses:0,scoredAttacks:0,attackPoints:0,scoredDefenses:0,defensePoints:0,pointEntries:[],missedAttacks:[]}]));
  for(const e of data.events){
    const row=rows.get(e.player);
    if(!row||!inWarPeriod(e,cwl,lo,hi)||(townHall!==null&&e.ownTownHall!==townHall))continue;
    if(e.kind==='missedAttack'){
      row.missedAttacks.push(e);
      continue;
    }
    if(!e.unhit)row[e.kind]=(row[e.kind]??0)+e.value;
    if(e.kind==='war'){
      row.attacks++;if(e.value===3)row.triples++;
      const points=attackScore(e);
      row.pointEntries.push({event:e,points});
      if(points!==null){row.scoredAttacks++;row.attackPoints+=points;}
    }
    if(e.kind==='defense'){
      if(!e.unhit)row.defenses++;
      const points=e.points;
      row.pointEntries.push({event:e,points});
      if(points!==null){
        row.scoredDefenses++;
        row.defensePoints+=points;
      }
    }
  }
  return [...rows.values()];
}
function rankWarRows(list){
  return list.filter(hasPointRecord)
    .sort((a,b)=>contribution(b)-contribution(a)||b.scoredAttacks-a.scoredAttacks||a.tag.localeCompare(b.tag))
    .map((row,index)=>{row.pointsRank=index+1;return row;});
}
let overviewSort=[{column:9,direction:1}];
const overviewSortValues=[
  row=>row.war.name,row=>row.war.townHall,
  row=>row.war.pointsRank?contribution(row.war):null,row=>row.war.pointsRank,
  row=>row.cwl?.pointsRank?contribution(row.cwl):null,row=>row.cwl?.pointsRank,
  row=>row.missed,row=>row.addedStars,row=>row.total,row=>row.rank
];
function compareOverviewRows(a,b){
  for(const {column,direction} of overviewSort){
    const value=overviewSortValues[column];
    const left=value(a),right=value(b);
    if(left==null&&right==null)continue;
    if(left==null)return 1;
    if(right==null)return -1;
    const difference=typeof left==='string'?left.localeCompare(right,'zh-TW'):left-right;
    if(difference)return difference*direction;
  }
  return (a.rank??Infinity)-(b.rank??Infinity)||a.war.tag.localeCompare(b.war.tag);
}
function overviewPodium(title,entries,trophies=false){
  const section=node('section','');
  section.className='overview-podium';
  section.append(node('h3',title));
  if(!entries.length){section.append(node('p','暫無可排名紀錄'));return section;}
  const list=node('ol','');
  entries.slice(0,3).forEach(({name,points},index)=>{
    const item=node('li','');
    const award=node('span',trophies?'🏆':['🥇','🥈','🥉'][index]);
    award.className='podium-award'+(trophies?' podium-trophy podium-'+(index+1):'');
    award.setAttribute('aria-hidden','true');
    const label=node('span',name);
    label.className='podium-name';
    item.append(award,label,node('strong',fmt(points)+' 分'));
    list.append(item);
  });
  section.append(list);
  return section;
}
function renderWarAwards(rows,lo,hi){
  const wars=(data.regularWarRosters??[]).filter(war=>war.day>=lo&&war.day<hi);
  const byTag=(a,b)=>a.tag.localeCompare(b.tag);
  const defense=rows.filter(row=>row.scoredDefenses)
    .sort((a,b)=>b.defensePoints-a.defensePoints||byTag(a,b))[0];
  const attack=rows.filter(row=>row.scoredAttacks)
    .sort((a,b)=>b.attackPoints-a.attackPoints||byTag(a,b))[0];
  const triple=wars.length?rows.filter(row=>row.attacks&&wars.every(war=>war.members.includes(row.tag)))
    .sort((a,b)=>b.triples*a.attacks-a.triples*b.attacks||b.attacks-a.attacks||byTag(a,b))[0]:null;
  const award=(title,icon,winner,value,description)=>{
    const card=node('section','');
    card.className='overview-podium';
    const symbol=node('span',icon);
    symbol.className='mvp-icon';
    symbol.setAttribute('aria-hidden','true');
    card.append(symbol,node('h3',title),node('p',winner?winner.name+' · '+value:'暫無符合資格的成員'),node('small',description));
    return card;
  };
  el('overview-awards').replaceChildren(
    award('防守','🛡️',defense,fmt(defense?.defensePoints)+' 分','一般部落戰防守積分最高'),
    award('進攻','⚔️',attack,fmt(attack?.attackPoints)+' 分','一般部落戰進攻積分最高'),
    award('三星','★★★',triple,triple?(100*triple.triples/triple.attacks).toFixed(2)+'%（'+triple.triples+'／'+triple.attacks+' 次）':'',
      '近 30 天已結束的一般部落戰全勤者中，三星率最高。')
  );
}
function renderOverview(){
  const lo=iso(new Date(+now-29*dayMs));
  const hi=iso(new Date(+now+dayMs));
  const latestSeason=data.events.reduce((latest,event)=>
    event.season&&event.season>latest?event.season:latest,'');
  const regular=collectWarRows(false,lo,hi);
  renderWarAwards(regular,lo,hi);
  const league=latestSeason?collectWarRows(true,latestSeason+'-01',null):[];
  const regularRanked=rankWarRows(regular);
  const leagueRanked=rankWarRows(league);
  const leagueByTag=new Map(league.map(row=>[row.tag,row]));
  const combined=regular.map(war=>{
    const cwl=leagueByTag.get(war.tag);
    const recorded=Boolean(war.pointsRank||cwl?.pointsRank);
    const total=recorded?contribution(war)+(cwl?contribution(cwl):0):null;
    const entries=[...war.pointEntries,...(cwl?.pointEntries??[])];
    const knownStars=entries.filter(({event})=>event.kind==='war'&&Number.isInteger(event.addedStars));
    const addedStars=knownStars.length?knownStars.reduce((sum,{event})=>sum+event.addedStars,0):null;
    const missed=cwl?.pointsRank||cwl?.pointEntries.length?cwl.missedAttacks.length:null;
    return {war,cwl,total,addedStars,missed,scoredAttacks:war.scoredAttacks+(cwl?.scoredAttacks??0)};
  }).sort((a,b)=>(a.total===null)-(b.total===null)||b.total-a.total||
    b.scoredAttacks-a.scoredAttacks||a.war.tag.localeCompare(b.war.tag));
  el('overview-period').textContent='一般部落戰 '+lo+' ～ '+iso(now)+' · CWL '+(latestSeason||'尚無輪次紀錄');
  const rank=row=>row?.pointsRank?'#'+row.pointsRank:'—';
  const score=row=>row?.pointsRank?fmt(contribution(row)):'—';
  combined.forEach((row,index)=>{row.rank=row.total===null?null:index+1;});
  const podiumRows=rows=>rows.slice(0,3).map(row=>({name:row.name,points:contribution(row)}));
  el('overview-podiums').replaceChildren(
    overviewPodium('一般部落戰前三名',podiumRows(regularRanked)),
    overviewPodium('CWL 前三名',podiumRows(leagueRanked)),
    overviewPodium('總排名前三名',combined.filter(row=>row.rank).slice(0,3)
      .map(row=>({name:row.war.name,points:row.total})),true)
  );
  combined.sort(compareOverviewRows);
  const headings=Array.from(document.querySelectorAll('#overview-table .overview-sort-headings th'));
  headings.forEach((th,column)=>{
    const label=th.dataset.label??=th.textContent;
    const index=overviewSort.findIndex(rule=>rule.column===column);
    const rule=overviewSort[index];
    const button=th.firstElementChild??node('button','');
    button.type='button';
    button.className='column-sort';
    button.textContent=label+(rule?' '+(rule.direction===1?'▲':'▼')+' '+(index+1):'');
    if(index===0)th.setAttribute('aria-sort',rule.direction===1?'ascending':'descending');
    else th.removeAttribute('aria-sort');
    button.onclick=event=>{
      const direction=rule?-rule.direction:[0,3,5,6,9].includes(column)?1:-1;
      if(!event.shiftKey)overviewSort=[{column,direction}];
      else if(rule)rule.direction=direction;
      else overviewSort.push({column,direction});
      renderOverview();
    };
    if(!button.parentElement)th.replaceChildren(button);
  });
  el('overview-rows').replaceChildren(...combined.map(({war,cwl,total,addedStars,missed,rank:totalRank})=>{
    const tr=node('tr','');
    const member=node('th',war.name);
    member.scope='row';
    member.className=[...war.name].length>12?'member-name-long':'';
    member.append(node('small',war.tag));
    const hall=node('td','');
    hall.append(townHallCell(war.townHall));
    const totalCell=node('td',fmt(total));
    totalCell.className='point-score';
    tr.append(member,hall,node('td',score(war)),node('td',rank(war)),node('td',score(cwl)),node('td',rank(cwl)),
      node('td',fmt(missed)),node('td',fmt(addedStars)),
      totalCell,node('td',totalRank===null?'—':'#'+totalRank));
    return tr;
  }));
  labelTableCells(el('overview-rows'),headings.map(th=>th.dataset.label));
}
function render(){
  const overview=warReport==='overview';
  el('overview').hidden=!overview;
  el('detail').hidden=overview;
  el('report-period').hidden=overview;
  el('war-period-modes').hidden=warReport!=='war';
  for(const type of ['overview','war','cwl'])el('report-'+type).setAttribute('aria-pressed',warReport===type);
  if(overview)el('war-summary').hidden=true;
  if(!data)return;
  if(overview){renderOverview();return;}
  const [start,end]=bounds(), lo=iso(start), hi=iso(end);
  const cwl=isCwlReport();
  const annual=!cwl&&mode==='year';
  el('range').textContent=cwl?lo.slice(0,7):annual?lo.slice(0,4)+' 年':lo+' ～ '+iso(new Date(+end-dayMs));
  for(const type of warPeriodModes)el(type).setAttribute('aria-pressed',mode===type);
  el('prev').setAttribute('aria-label',mode==='days30'?'前 30 天':'上一期');
  el('next').setAttribute('aria-label',mode==='days30'?'後 30 天':'下一期');
  el('next').disabled=(cwl?cwlOffset:offset)>=0;
  el('prev').disabled=annual&&Boolean(data.historyStart)&&lo<=data.historyStart;
  if(annual){
    el('prev').setAttribute('aria-label','上一年');
    el('next').setAttribute('aria-label','下一年');
  }
  if(cwl){
    el('prev').setAttribute('aria-label','上一月');
    el('next').setAttribute('aria-label','下一月');
  }
  const onField=new Set((data.cwlLineups??[]).filter(lineup=>lineup.expires>Date.now()).flatMap(lineup=>lineup.tags));
  const thFilter=el('war-th-filter');
  const selectedTH=thFilter.value;
  const levels=[...new Set(data.events.filter(event=>inWarPeriod(event,cwl,lo,hi))
    .map(event=>event.ownTownHall).filter(Number.isInteger))].sort((a,b)=>b-a);
  thFilter.replaceChildren(new Option('所有大本營',''),...levels.map(level=>new Option('當場 TH'+level,level)));
  if(levels.includes(Number(selectedTH)))thFilter.value=selectedTH;
  const list=collectWarRows(cwl,lo,hi,thFilter.value?Number(thFilter.value):null);
  const active=list.filter(r=>r.attacks);
  const attacks=active.reduce((sum,r)=>sum+r.attacks,0);
  const triples=active.reduce((sum,r)=>sum+r.triples,0);
  const stars=active.reduce((sum,r)=>sum+r.war,0);
  const scoredAttacks=active.reduce((sum,r)=>sum+r.scoredAttacks,0);
  const leaders=list.filter(r=>r.scoredAttacks||r.scoredDefenses).sort((a,b)=>contribution(b)-contribution(a)||b.scoredAttacks-a.scoredAttacks||a.tag.localeCompare(b.tag)).slice(0,15);
  const candidateTags=new Set(leaders.map(r=>r.tag));
  rankWarRows(list);
  const summary=el('war-summary');
  summary.hidden=category!=='war';
  summary.classList.toggle('with-war-count',!cwl);
  summary.replaceChildren();
  if(!cwl){
    const count=data.regularWarDays?.filter(day=>day>=lo&&day<hi).length;
    const item=node('div','');
    item.append(node('small','部落戰場數'),node('strong',count==null?'—':fmt(count)+' 場'));
    summary.append(item);
  }
  for(const [label,value] of [['參與人次',active.length+' 人'],['總攻擊次數',fmt(attacks)],['平均攻擊戰星',attacks?(stars/attacks).toFixed(2):'—'],['整體三星率',attacks?Math.round(100*triples/attacks)+'%':'—']]){
    const item=node('div','');item.append(node('small',label),node('strong',value));summary.append(item);
  }
  for(const key of Object.keys(views)){
    const recorded=list.filter(r=>r[key]!==null);
    const card=el(key);
    card.setAttribute('aria-pressed',key===category);
    card.querySelector('strong').textContent=fmt(recorded.length?recorded.reduce((s,r)=>s+r[key],0):null);
    card.querySelector('span').textContent=recorded.length+' 位成員有紀錄';
  }
  const view=views[category];
  el('title').textContent=cwl?'CWL 成員表現':view.title;
  el('columns').replaceChildren(...columnKeys[category].map(key=>{
    const th=document.createElement('th');
    th.scope='col';
    const index=sorting[category].findIndex(rule=>rule.key===key);
    const rule=sorting[category][index];
    const button=node('button',labels[key]+(rule?' '+(rule.direction===1?'▲':'▼')+' '+(index+1):''));
    button.className='column-sort';
    button.onclick=event=>changeSort(key,event.shiftKey||el('multi').checked);
    if(rule)th.setAttribute('aria-sort',sorting[category].length>1?'other':rule.direction===1?'ascending':'descending');
    button.setAttribute('aria-label',labels[key]+(rule?'，第 '+(index+1)+' 優先，'+(rule.direction===1?'升冪':'降冪'):'，點選排序'));
    th.append(button);return th;
  }));
  el('sort-rules').replaceChildren(...sorting[category].map((rule,index)=>{
    const button=node('button',(index+1)+' '+labels[rule.key]+' '+(rule.direction===1?'升冪':'降冪')+' ×');
    button.setAttribute('aria-label','移除'+labels[rule.key]+'排序');
    button.onclick=()=>{sorting[category].splice(index,1);render();};
    return button;
  }));
  el('war-formulas').hidden=category!=='war';
  el('war-total-formula').textContent=cwl
    ?'總積分 ＝ 進攻積分 ＋ 防守積分 − 漏打扣分（上場但未進攻，每場扣 '+missedAttackPenalty+' 分）'
    :'總積分 ＝ 進攻積分 ＋ 防守積分';
  el('note').textContent='— 表示本期沒有可用紀錄。'+(cwl?view.note.replace('有可計分進攻或防守紀錄者依總積分列入前 15 位 CWL 候選。',''):view.note);
  const q=el('search').value.trim().toLowerCase();
  const matches=list.filter(r=>(!thFilter.value||r.pointEntries.length||r.missedAttacks.length)
    &&(r.name+' '+r.tag).toLowerCase().includes(q)).sort(compareRows);
  el('count').textContent=matches.length+' 位成員 · '+(category==='war'?(cwl?'本月 CWL · ':'CWL 候選 '+leaders.length+' / 15 人 · ')+'依進攻與防守總積分，'+scoredAttacks+' / '+attacks+' 次攻擊可計分':'依本期紀錄排序');
  if(annual&&data.historyStart&&data.historyStart>lo){
    el('count').textContent+=' · 該年度僅回補 '+data.historyStart+' 起的戰績';
  }
  el('rows').replaceChildren();el('empty').hidden=matches.length>0;
  for(const r of matches){
    const tr=document.createElement('tr'),name=node('td','');const playerName=node('span',r.name);playerName.className=[...r.name].length>12?'member-name member-name-long':'member-name';name.append(playerName,node('small',r.tag));
    if(!cwl&&category==='war'&&onField.has(r.tag)){
      const badge=node('span','已上場');
      badge.className='cwl-lineup-badge';
      badge.title='已排入目前準備中或進行中的 CWL 輪次';
      name.append(badge);
    }
    tr.append(name);
    if(category==='war' && candidateTags.has(r.tag)){
      tr.className='leader-row';
    }
    for(const v of view.values(r)){
      const cell=document.createElement('td');
      if(typeof v==='string')cell.textContent=v;else cell.append(v);
      tr.append(cell);
    }
    el('rows').append(tr);
  }
  labelTableCells(el('rows'),columnKeys[category].map(key=>labels[key]));
}
for(const type of warPeriodModes)el(type).onclick=()=>{mode=type;offset=0;render();};
function moveReportPeriod(step){
  if(isCwlReport())cwlOffset=step===0?0:cwlOffset+step;
  else offset=step===0?0:offset+step;
  render();
}
el('prev').onclick=()=>moveReportPeriod(-1);
el('next').onclick=()=>moveReportPeriod(1);
el('today').onclick=()=>moveReportPeriod(0);
for(const type of ['overview','war','cwl'])el('report-'+type).onclick=()=>{warReport=type;category='war';render();};
el('search').oninput=render;
el('war-th-filter').onchange=render;
for(const key of Object.keys(views))el(key).onclick=()=>{category=key;render();};
function showReport(report){
  data=report;
  el('clan').textContent=data.name+' '+data.tag;
  el('source').textContent='';
  render();
}
function reportStatus(report){
  return '資料更新於 '+new Date(report.updated).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+'。戰績回補起日 '+report.historyStart+'，僅涵蓋目前成員與來源已收錄紀錄。 '+report.warnings.join(' ');
}
let loading=false;
async function load(force=false){
  if(loading)return;
  loading=true;el('refresh').disabled=true;
  const saved=readCache();
  if(saved&&!data)showReport(saved);
  try{
    if(!force&&saved&&Date.now()-new Date(saved.updated).getTime()<cacheLifetime){
      el('status').textContent='使用瀏覽器快取。'+reportStatus(saved);return;
    }
    el('status').textContent='正在向 ClashKing 查詢…';
    const report=await fetchReport(message=>{el('status').textContent=message;});
    showReport(report);el('status').textContent=reportStatus(report);
  }catch(error){
    el('status').textContent='更新失敗：'+error.message+(data?'。顯示上次資料。'+reportStatus(data):'。請確認網路後按更新資料重試。');
  }finally{loading=false;el('refresh').disabled=false;}
}
el('refresh').onclick=()=>load(true);
el('points-close').onclick=()=>el('points-dialog').close();
el('show-full-destruction').onchange=()=>renderPointTable('defense');
el('points-dialog').onclick=event=>{if(event.target===el('points-dialog'))el('points-dialog').close();};
for(const type of ['attack','defense']){
  document.querySelectorAll('.points-'+type+'-table th').forEach((th,index)=>{
    const label=th.textContent.trim();
    const button=node('button',label);
    button.type='button';button.className='point-sort';button.dataset.label=label;
    button.setAttribute('aria-label',label+'，點選排序');
    button.onclick=event=>changePointSort(type,pointSortKeys[index],event.shiftKey);
    th.replaceChildren(button);
  });
}
render();
load();

