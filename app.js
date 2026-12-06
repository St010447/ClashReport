const el = id => document.getElementById(id);
const dayMs = 86400000;
const iso = date => date.toISOString().slice(0,10);
const now = new Date(iso(new Date(Date.now()+8*3600000))+'T00:00:00Z');
let mode='days30', offset=0, data;
let category='war';
const sorting={war:[{key:'contribution',direction:-1}],raid:[{key:'raid',direction:-1}],games:[{key:'games',direction:-1}]};
const pointSorting={attack:[],defense:[]};
const pointSortKeys=['stars','percent','name','rank','townHall','points'];
let activePointRow=null;


const columnKeys={war:['name','townHall','attacks','war','triples','defenseTriples','attackPoints','defensePoints','contribution','pointsRank'],raid:['name','raid'],games:['name','games']};
const labels={name:'成員',townHall:'大本營',attacks:'攻擊次數',war:'攻擊戰星',attackPoints:'進攻積分',defensePoints:'防守積分',contribution:'總積分',pointsRank:'積分排名',triples:'進攻三星率',defenseTriples:'防守被三星率',raid:'掠奪首都金幣',games:'競賽積分'};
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
  if(key==='contribution')return row.scoredAttacks||row.scoredDefenses?contribution(row):null;
  if(key==='attackPoints')return row.scoredAttacks?row.attackPoints:null;
  if(key==='defensePoints')return row.scoredDefenses?row.defensePoints:null;
  if(key==='triples')return row.attacks?row.triples/row.attacks:null;
  if(key==='defenseTriples')return row.defenses?row.defenseTriples/row.defenses:null;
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
  war:{title:'部落戰表現',columns:['大本營','攻擊次數','攻擊戰星','進攻三星率','防守被三星率','進攻積分','防守積分','總積分','積分排名'],values:r=>[townHallCell(r.townHall),fmt(r.attacks||null),warStarsCell(r.war),rateCell(r.triples,r.attacks,false),rateCell(r.defenseTriples,r.defenses,true),fmt(r.scoredAttacks?r.attackPoints:null),fmt(r.scoredDefenses?r.defensePoints:null),contributionCell(r),r.pointsRank?'#'+r.pointsRank:'—'],note:'進攻積分 = 四捨五入［取得星數 ×（對手大本營 + 排名權重）］；防守積分 = 四捨五入［守住星數 ×（進攻者大本營 + 排名權重）］，防守每場只計對手最佳進攻。排名權重 = 5 ×（戰爭人數 − 對手順位）÷（戰爭人數 − 1），最高加 5 點；零星仍為 0 分。未受攻擊不給防守分。總積分 = 進攻積分 + 防守積分。積分排名包含本期有可計分紀錄的成員，同分依有效進攻次數、玩家標籤排列。有可計分進攻或防守紀錄者依總積分列入前 15 位 CWL 候選。缺等級、順位或戰爭人數時不計分。一般戰與聯盟戰合計，重複目標逐次計分。進攻與防守回補近 12 個曆月的已收錄紀錄，較早月份可能不完整。'},
  raid:{title:'首都突襲成員明細',columns:['掠奪首都金幣'],values:r=>[fmt(r.raid)],note:'依突襲週末結束日統計。'},
  games:{title:'部落競賽成員明細',columns:['競賽積分'],values:r=>[fmt(r.games)],note:'依本期已記錄的積分增量統計。'}
};
function bounds() {
  const y=now.getUTCFullYear(), m=now.getUTCMonth();
  if(mode==='days30'){
    const end=now.getTime()+dayMs+offset*30*dayMs;
    return [new Date(end-30*dayMs),new Date(end)];
  }
  if(mode==='month') return [new Date(Date.UTC(y,m+offset,1)), new Date(Date.UTC(y,m+offset+1,1))];
  const monday = now.getTime() - ((now.getUTCDay()+6)%7)*dayMs + offset*7*dayMs;
  return [new Date(monday),new Date(monday+7*dayMs)];
}
function node(tag,content){const n=document.createElement(tag);n.textContent=content;return n;}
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
function battlePoints(stars,level,position,size){
  if(!Number.isInteger(stars)||stars<0||stars>3||!Number.isInteger(level)||level<1||!Number.isInteger(size)||size<1||!Number.isInteger(position)||position<1||position>size)return null;
  const rankWeight=size>1?5*(size-position)/(size-1):0;
  return Math.round(stars*(level+rankWeight));
}
function contribution(r){return r.attackPoints+r.defensePoints;}
function contributionCell(r){
  if(!r.scoredAttacks&&!r.scoredDefenses)return '—';
  const button=node('button','');
  button.type='button';
  button.className='contribution';
  button.setAttribute('aria-label',r.name+' 總積分 '+fmt(contribution(r))+'，查看計分明細');
  button.append(node('b',fmt(contribution(r))),node('small',r.scoredAttacks+' 次進攻 / '+r.scoredDefenses+' 場防守'));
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
  starCell.append(pointStars(stars,attack?'獲得':'被取'));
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
    opponent.append(node('span',event.opponentName||'對手'));
  }
  opponent.append(node('small',event.day));
  tr.append(opponent);
  const level=attack?event.defenderTownhall:event.opponentTownhall;
  const position=attack?event.defenderMapPosition:event.opponentMapPosition;
  tr.append(node('td',Number.isInteger(position)?'#'+position+' / '+event.warSize:'—'));
  tr.append(node('td',Number.isInteger(level)?'TH'+level:'—'));
  const score=node('td',points===null?'—':fmt(points));
  score.className='point-score';
  tr.append(score);
  return tr;
}
function pointSortValue(entry,type,key){
  const {event,points}=entry;
  if(key==='stars')return type==='attack'?event.value:3-event.value;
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
  const entries=activePointRow.pointEntries.filter(x=>x.event.kind===(type==='attack'?'war':'defense'));
  entries.sort((a,b)=>comparePointEntries(a,b,type));
  el('points-'+type+'-count').textContent=entries.length+(type==='attack'?' 次':' 場');
  el('points-'+type+'-rows').replaceChildren(...entries.map(x=>pointTableRow(x,type==='attack')));
  el('points-'+type+'-empty').hidden=entries.length>0;
  const buttons=document.querySelectorAll('.points-'+type+'-table .point-sort');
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
  el('points-period').textContent=el('range').textContent+' · 戰爭結束日歸入此期間';
  el('points-attack').textContent=fmt(r.attackPoints);
  el('points-defense').textContent=fmt(r.defensePoints);
  el('points-total').textContent=fmt(contribution(r));
  activePointRow=r;
  renderPointTable('attack');
  renderPointTable('defense');
  dialog.showModal();
}
function rateCell(triples,attempts,lowerIsBetter){
  if(!attempts)return '—';
  const value=Math.round(100*triples/attempts);
  const wrapper=node('div','');
  wrapper.className='rate';
  wrapper.style.setProperty('--rate-strength',(lowerIsBetter?100-value:value)+'%');
  const percent=node('span',value+'%');
  percent.className='rate-value';
  wrapper.append(percent,node('small',triples+' / '+attempts+' 次'));
  return wrapper;
}
function render(){
  if(!data)return;
  const [start,end]=bounds(), lo=iso(start), hi=iso(end);
  el('range').textContent=lo+' ～ '+iso(new Date(+end-dayMs));
  for(const type of ['days30','week','month'])el(type).setAttribute('aria-pressed',mode===type);
  el('prev').setAttribute('aria-label',mode==='days30'?'前 30 天':'上一期');
  el('next').setAttribute('aria-label',mode==='days30'?'後 30 天':'下一期');
  el('next').disabled=offset>=0;
  const rows=new Map(Object.entries(data.members).map(([tag,name])=>[tag,{tag,name,townHall:data.townHalls?.[tag]??null,war:null,raid:null,games:null,attacks:0,triples:0,defenses:0,defenseTriples:0,scoredAttacks:0,attackPoints:0,scoredDefenses:0,defensePoints:0,pointEntries:[]}]));
  for(const e of data.events){
    const row=rows.get(e.player);
    if(!row || e.day<lo || e.day>=hi)continue;
    row[e.kind]=(row[e.kind]??0)+e.value;
    if(e.kind==='war'){
      row.attacks++;if(e.value===3)row.triples++;
      const points=battlePoints(e.value,e.defenderTownhall,e.defenderMapPosition,e.warSize);
      row.pointEntries.push({event:e,points});
      if(points!==null){row.scoredAttacks++;row.attackPoints+=points;}
    }
    if(e.kind==='defense'){
      row.defenses++;if(e.value===0)row.defenseTriples++;
      const points=battlePoints(e.value,e.opponentTownhall,e.opponentMapPosition,e.warSize);
      row.pointEntries.push({event:e,points});
      if(points!==null){row.scoredDefenses++;row.defensePoints+=points;}
    }
  }
  const list=[...rows.values()];
  const active=list.filter(r=>r.attacks);
  const attacks=active.reduce((sum,r)=>sum+r.attacks,0);
  const triples=active.reduce((sum,r)=>sum+r.triples,0);
  const stars=active.reduce((sum,r)=>sum+r.war,0);
  const scoredAttacks=active.reduce((sum,r)=>sum+r.scoredAttacks,0);
  const leaders=list.filter(r=>r.scoredAttacks||r.scoredDefenses).sort((a,b)=>contribution(b)-contribution(a)||b.scoredAttacks-a.scoredAttacks||a.tag.localeCompare(b.tag)).slice(0,15);
  const candidateTags=new Set(leaders.map(r=>r.tag));
  list.filter(r=>r.scoredAttacks||r.scoredDefenses)
    .sort((a,b)=>contribution(b)-contribution(a)||b.scoredAttacks-a.scoredAttacks||a.tag.localeCompare(b.tag))
    .forEach((r,index)=>{r.pointsRank=index+1;});
  const summary=el('war-summary');
  summary.hidden=category!=='war';
  summary.replaceChildren();
  for(const [label,value] of [['有攻擊紀錄',active.length+' 人'],['總攻擊次數',fmt(attacks)],['平均攻擊戰星',attacks?(stars/attacks).toFixed(2):'—'],['整體三星率',attacks?Math.round(100*triples/attacks)+'%':'—']]){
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
  el('title').textContent=view.title;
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
  el('note').textContent='— 表示本期沒有可用紀錄。'+view.note;
  const q=el('search').value.trim().toLowerCase();
  const matches=list.filter(r=>(r.name+' '+r.tag).toLowerCase().includes(q)).sort(compareRows);
  el('count').textContent=matches.length+' 位成員 · '+(category==='war'?'CWL 候選 '+leaders.length+' / 15 人 · 依進攻與防守總積分，'+scoredAttacks+' / '+attacks+' 次攻擊可計分':'依本期紀錄排序');
  el('rows').replaceChildren();el('empty').hidden=matches.length>0;
  for(const r of matches){
    const tr=document.createElement('tr'),name=node('td',r.name);name.append(node('small',r.tag));tr.append(name);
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
}
for(const type of ['days30','week','month'])el(type).onclick=()=>{mode=type;offset=0;render();};
el('prev').onclick=()=>{offset--;render();};el('next').onclick=()=>{offset++;render();};el('today').onclick=()=>{offset=0;render();};
el('search').oninput=render;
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
    el('status').textContent='正在直接向 ClashKing 查詢…';
    const report=await fetchReport(message=>{el('status').textContent=message;});
    showReport(report);el('status').textContent=reportStatus(report);
  }catch(error){
    el('status').textContent='更新失敗：'+error.message+(data?'。顯示上次資料。'+reportStatus(data):'。請確認網路後按更新資料重試。');
  }finally{loading=false;el('refresh').disabled=false;}
}
el('refresh').onclick=()=>load(true);
el('points-close').onclick=()=>el('points-dialog').close();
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
load();

