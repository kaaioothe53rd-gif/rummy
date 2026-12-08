import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { calculateScores, cardScore, discardFromHand, drawFromDeck, isGreedyCard, isValidMeld, layOff, meldFromHand, pickUpDiscardMeld, resolveDarkKnock, startGame } from "./game/rules";
import type { Card, GameState, Meld, Player } from "./game/types";
import { useOnlineRoom } from "./online/useOnlineRoom";

const PLAYER_COLORS = ["#b86b50", "#5e83a6", "#78945f", "#a17bb1"];
const colorFor = (players: Player[], playerId: string) => PLAYER_COLORS[Math.max(0, players.findIndex(p => p.id === playerId)) % PLAYER_COLORS.length];

function CardView({ card, selected=false, onClick, compact=false }: {
  card:Card; selected?:boolean; onClick?:()=>void; compact?:boolean;
}) {
  const red=card.suit==="♥"||card.suit==="♦";
  return <button type="button" aria-label={`${card.rank} of ${card.suit}`} onClick={onClick} className={`playing-card ${red?"red":"black"} ${selected?"selected":""} ${isGreedyCard(card)?"greedy-card":""} ${compact?"compact-card":""}`}>
    <span className="card-corner"><strong>{card.rank}</strong><span>{card.suit}</span></span><span className="card-center">{card.suit}</span><span className="card-corner inverted"><strong>{card.rank}</strong><span>{card.suit}</span></span>
  </button>;
}
function CardBack(){return <div className="card-back"><div className="card-back-inner"><span className="back-mark">D</span></div></div>;}
const STATUS_LABELS:Record<string,string> = {
 darkness:"☾ Darkness",crowned:"♛ Crowned",layOffEnd:"↗ Lay-Off End",greedyEnd:"✦ Greedy End",knock:"♜ Knock",
 darkKnock:"🌑 Dark Knock",flushKnock:"🌈 Flush Knock",darkFlushKnock:"✧ Dark Flush Knock",
 greedyLayOffAssist:"Greedy Lay-Off Assist",layOffDiscard:"Lay-Off Discard",fullDiscard:"Full Discard",stupid:"Stupid",
 crownAssist:"Crown Assist",greedyAssist:"Greedy Assist",crownAssistWarning:"⚠ WARNING · Crown Assist",greedyAssistWarning:"⚠ WARNING · Greedy Assist"
};
const STATUS_ANIMATIONS = ["knock","darkKnock","flushKnock","darkFlushKnock","crownAssist","greedyAssist","greedyLayOffAssist","layOffDiscard","fullDiscard","stupid"] as const;
const BONUS_TEXT:Record<string,string> = {
 knock:"+50",darkKnock:"×2",flushKnock:"×2",darkFlushKnock:"×4",
 crownAssist:"−50",greedyAssist:"−50",greedyLayOffAssist:"−50",layOffDiscard:"−50",fullDiscard:"−50",stupid:"−50"
};
const PENALTY_KEYS = ["greedyLayOffAssist","layOffDiscard","fullDiscard","stupid","crownAssist","greedyAssist"] as const;
function Status({player}:{player:Player}) {
 const s=player.status;
 return <div className="status-pills">{Object.entries(s).filter(([key,value])=>value&&STATUS_LABELS[key]).map(([key])=><span key={key} className={`status-pill status-${key} ${key.endsWith("Warning")?"warning":""}`}>{STATUS_LABELS[key]}{PENALTY_KEYS.includes(key as typeof PENALTY_KEYS[number])&&(player.penalties?.[key as typeof PENALTY_KEYS[number]]??(s[key as typeof PENALTY_KEYS[number]]?1:0))>1? ` ×${player.penalties?.[key as typeof PENALTY_KEYS[number]]}` : ""}</span>)}</div>;
}
function MeldView({meld,players,selected,onSelect,simulatedCardIds}:{meld:Meld;players:Player[];selected:boolean;onSelect:()=>void;simulatedCardIds:string[]}) {
  const owner=players.find(p=>p.id===meld.ownerId);
  return <div role="button" tabIndex={0} className={`meld-group ${selected?"target-selected":""}`} style={{"--owner-color":colorFor(players,meld.ownerId)} as CSSProperties} onClick={onSelect} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect();}}} aria-label={`Select ${owner?.name} meld as a lay-off target`}>
    <span className="meld-meta"><strong>{owner?.name} · {meld.kind}</strong><span>{meld.cards.length} cards</span></span>
    <span className="meld-cards">{meld.cards.map(card=>{
      const contributor=meld.laidOffBy[card.id];
      return <span className={`meld-card ${simulatedCardIds.includes(card.id)?"dark-simulated-card":""}`} key={card.id} style={contributor?{"--contributor-color":colorFor(players,contributor)} as CSSProperties:undefined}>
        <CardView card={card} compact/>
        {contributor&&<span className="layoff-credit" title={`Laid off by ${players.find(p=>p.id===contributor)?.name??"another player"}`}>↗</span>}
      </span>;
    })}</span>
  </div>;
}
function PlayerField({player,players,game,selectedMeld,onSelectMeld,animation,simulatedCardIds}:{player:Player;players:Player[];game:GameState;selectedMeld:string|null;onSelectMeld:(id:string)=>void;animation:string|null;simulatedCardIds:string[]}) {
  const melds=game.melds.filter(m=>m.ownerId===player.id);
  const color=colorFor(players,player.id);
  return <section className="player-field" style={{"--player-color":color} as CSSProperties}>{animation&&<div key={animation} className={`bonus-animation ${animation}`}><span>{STATUS_LABELS[animation]??animation}</span><span className="bonus-amount">{BONUS_TEXT[animation]??""}</span></div>}
    <div className="meld-player-name"><span className="player-color-dot"/><strong>{player.name}</strong><span className="field-hand-count">{player.handCount ?? player.hand.length} cards</span><Status player={player}/></div>
    <div className="player-melds">{melds.map(m=><MeldView key={m.id} meld={m} players={players} selected={selectedMeld===m.id} onSelect={()=>onSelectMeld(m.id)} simulatedCardIds={simulatedCardIds}/>)}{melds.length===0&&<span className="no-melds">No melds yet</span>}</div>
  </section>;
}
export default function App(){
 const [mode,setMode]=useState<"local"|"online">("local");
 const [onlineName,setOnlineName]=useState("Player");
 const [joinCode,setJoinCode]=useState("");
 const online=useOnlineRoom(mode==="online");
 const [count,setCount]=useState(2);
 const [names,setNames]=useState(["Player 1","Player 2","Player 3","Player 4"]);
 const [game,setGame]=useState<GameState|null>(null);
 const [darkMode,setDarkMode]=useState(false);
 const [darkActions,setDarkActions]=useState<({type:"meld";cardIds:string[]}|{type:"layoff";meldId:string;cardIds:string[]})[]>([]);
 const darkBaseGame=useRef<GameState|null>(null);
 const previousStatuses=useRef<Record<string,Record<string,number>>>({});
 const [bonusAnimation,setBonusAnimation]=useState<{playerId:string;key:string;nonce:number}|null>(null);
 const [bonusQueue,setBonusQueue]=useState<{playerId:string;key:string;nonce:number}[]>([]);
 const [animationPage,setAnimationPage]=useState(window.location.pathname==="/animations");
 const [handSel,setHandSel]=useState<string[]>([]);
 const [rowSel,setRowSel]=useState<string[]>([]);
 const [selectedMeld,setSelectedMeld]=useState<string|null>(null);
 const [dragPreview,setDragPreview]=useState<{cardId:string;x:number;y:number;index:number}|null>(null);
 const [dealAnimationIds,setDealAnimationIds]=useState<string[]>([]);
 const dealAnimationTimer=useRef<number|null>(null);
 const flipFrameIds=useRef<number[]>([]);
 const previousOnlineHandIds=useRef<string[]>([]);
 // Hand order is a per-client presentation preference, not authoritative game state.
 // Keep it across server snapshots and append newly received cards in server order.
 const onlineHandOrder=useRef<Map<string,string[]>>(new Map());
 const handContainerRef=useRef<HTMLDivElement|null>(null);
 const dragSession=useRef<{cardId:string;pointerId:number;startX:number;startY:number;active:boolean}|null>(null);
 const skipNextHandClick=useRef(false);
 const flipPositions=useRef<Map<string,DOMRect>|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{
   if(mode!=="online"||!online.game){setGame(null);return;}
   const snapshot=structuredClone(online.game);
   if(online.identity){
     const player=snapshot.players.find(item=>item.id===online.identity?.playerId);
     if(player){
       const currentIds=player.hand.map(card=>card.id);
       const present=new Set(currentIds);
       const remembered=onlineHandOrder.current.get(player.id)??[];
       const ordered=[...remembered.filter(id=>present.has(id)),...currentIds.filter(id=>!remembered.includes(id))];
       onlineHandOrder.current.set(player.id,ordered);
       const cardsById=new Map(player.hand.map(card=>[card.id,card]));
       player.hand=ordered.map(id=>cardsById.get(id)).filter((card):card is Card=>!!card);
     }
   }
   setGame(snapshot);
   if(darkBaseGame.current){darkBaseGame.current=null;setDarkActions([]);}
 },[mode,online.game,online.identity?.playerId]);
 useEffect(()=>{if(mode==="online"&&online.error&&darkBaseGame.current){setGame(structuredClone(darkBaseGame.current));darkBaseGame.current=null;setDarkActions([]);setDarkMode(false);}},[mode,online.error]);
 useEffect(()=>{
   if(!game)return;
   for(const p of game.players){
     const before=previousStatuses.current[p.id]??{};
     const currentValues:Record<string,number>={};
     for(const key of STATUS_ANIMATIONS){
       const isPenalty=PENALTY_KEYS.includes(key as typeof PENALTY_KEYS[number]);
       const count=isPenalty
         ?p.penalties?.[key as typeof PENALTY_KEYS[number]]??(p.status[key]?1:0)
         :p.status[key]?1:0;
       currentValues[key]=count;
       const previousCount=before[key]??0;
       for(let occurrence=previousCount;occurrence<count;occurrence++){
         setBonusQueue(queue=>[...queue,{playerId:p.id,key,nonce:Date.now()+occurrence+queue.length}]);
       }
     }
     previousStatuses.current[p.id]=currentValues;
   }
 },[game]);
 useEffect(()=>{if(!bonusAnimation&&bonusQueue.length)setBonusAnimation(bonusQueue[0]);},[bonusAnimation,bonusQueue]);
 useEffect(()=>{if(!bonusAnimation)return;const timer=window.setTimeout(()=>{setBonusAnimation(null);setBonusQueue(queue=>queue.slice(1));},2200);return()=>window.clearTimeout(timer);},[bonusAnimation]);
 const current=game?.players[game.turnIndex];
 const localPlayer=mode==="online"&&online.identity?game?.players.find(player=>player.id===online.identity?.playerId):current;
 const isMyTurn=mode!=="online"||current?.id===online.identity?.playerId;
 const hand=localPlayer?.hand??[];
 const selected=hand.filter(c=>handSel.includes(c.id));
 const scores=useMemo(()=>game?.status==="finished"&&game?calculateScores(game):null,[game]);
 const locked=!!localPlayer?.status.darkness;
 const canMeld=!!game&&isMyTurn&&game.phase==="phase2"&&(!locked||darkMode)&&isValidMeld(selected)&&hand.length>selected.length;
 const canDiscard=game?.phase==="phase2"&&isMyTurn&&handSel.length===1;
 function playDealAnimation(ids:string[]){
   if(dealAnimationTimer.current!==null)window.clearTimeout(dealAnimationTimer.current);
   setDealAnimationIds(ids);
   dealAnimationTimer.current=window.setTimeout(()=>setDealAnimationIds([]),450);
 }
 useEffect(()=>{
   if(mode!=="online"||!online.game||!online.identity){
     previousOnlineHandIds.current=[];
     return;
   }
   const player=online.game.players.find(item=>item.id===online.identity?.playerId);
   if(!player)return;
   const previous=new Set(previousOnlineHandIds.current);
   const added=player.hand.filter(card=>!previous.has(card.id)).map(card=>card.id);
   if(added.length)playDealAnimation(added);
   previousOnlineHandIds.current=player.hand.map(card=>card.id);
 },[mode,online.game,online.identity?.playerId]);
 function act(fn:()=>GameState, action?:Parameters<typeof online.sendAction>[0]){
   if(mode==="online"){
     if(action)online.sendAction(action);
     setHandSel([]);setRowSel([]);setSelectedMeld(null);
     return;
   }
   try{
     const previousPlayer=current;
     const next=fn();
     const nextPlayer=previousPlayer?next.players.find(p=>p.id===previousPlayer.id):undefined;
     const previousIds=new Set(previousPlayer?.hand.map(card=>card.id)??[]);
     const addedIds=nextPlayer?.hand.filter(card=>!previousIds.has(card.id)).map(card=>card.id)??[];
     if(addedIds.length)playDealAnimation(addedIds);
     setGame(next);setError("");setHandSel([]);setRowSel([]);setSelectedMeld(null);
   }catch(e){setError(e instanceof Error?e.message:"Invalid action.");}
 }
 function begin(){if(mode==="online"){online.startGame();return;}try{
   const next=startGame(names.slice(0,count));
   playDealAnimation(next.players.flatMap(player=>player.hand.map(card=>card.id)));
   setGame(next);setHandSel([]);setRowSel([]);setSelectedMeld(null);setError("");
 }catch(e){setError(e instanceof Error?e.message:"Could not start.");}}
 function toggle(list:string[],set:(v:string[])=>void,id:string){if(mode==="online"&&!isMyTurn)return;set(list.includes(id)?list.filter(x=>x!==id):[...list,id]);setError("");}
 function pickup(){if(game)act(()=>pickUpDiscardMeld(game,handSel,rowSel),{type:"pickup",handCardIds:handSel,discardCardIds:rowSel});}
 function meld(){
   if(!game)return;
   if(darkMode){try{const next=meldFromHand(game,handSel,true);setGame(next);setDarkActions(a=>[...a,{type:"meld",cardIds:[...handSel]}]);setHandSel([]);setError("");}catch(e){setError(e instanceof Error?e.message:"Invalid simulated meld.");}return;}
   act(()=>meldFromHand(game,handSel),{type:"meld",cardIds:handSel});
 }
 function discard(){
   if(!game||handSel.length!==1)return;
   if(darkMode){
     if(hand.length!==1){setError("Dark Mode only becomes real when this discard Knocks. Cancel Dark Mode to end your turn normally.");return;}
     const discardCardId=handSel[0];
     if(mode==="online")online.sendAction({type:"dark-knock",actions:darkActions,discardCardId});
     else if(darkBaseGame.current){try{setGame(resolveDarkKnock(darkBaseGame.current,darkActions,discardCardId));}catch(e){setError(e instanceof Error?e.message:"Dark Knock failed.");}}
     setDarkMode(false);setDarkActions([]);if(mode!=="online")darkBaseGame.current=null;setHandSel([]);setSelectedMeld(null);return;
   }
   act(()=>discardFromHand(game,handSel[0]),{type:"discard",cardId:handSel[0]});
 }
 function enterDarkMode(){
   if(!game||!localPlayer?.status.darkness||!isMyTurn||game.phase!=="phase2")return;
   darkBaseGame.current=structuredClone(game);setDarkActions([]);setDarkMode(true);setHandSel([]);setSelectedMeld(null);setError("");
 }
 function cancelDarkMode(){
   if(!darkMode)return;
   if(mode==="online"&&online.game){const snapshot=structuredClone(online.game);const p=snapshot.players.find(x=>x.id===online.identity?.playerId);if(p){const order=onlineHandOrder.current.get(p.id)??[];const map=new Map(p.hand.map(card=>[card.id,card]));p.hand=[...order.filter(id=>map.has(id)).map(id=>map.get(id)!),...p.hand.filter(card=>!order.includes(card.id))];}setGame(snapshot);}
   else if(darkBaseGame.current)setGame(structuredClone(darkBaseGame.current));
   setDarkMode(false);setDarkActions([]);darkBaseGame.current=null;setHandSel([]);setSelectedMeld(null);
 }
 function chooseMeld(id:string){
   if(!game||!isMyTurn||game.phase!=="phase2"||(locked&&!darkMode)||game.status!=="playing")return;
   if(!handSel.length){setSelectedMeld(selectedMeld===id?null:id);return;}
   if(darkMode){try{const next=layOff(game,id,handSel,true);setGame(next);setDarkActions(a=>[...a,{type:"layoff",meldId:id,cardIds:[...handSel]}]);setHandSel([]);setSelectedMeld(null);setError("");}catch(e){setSelectedMeld(id);setError(e instanceof Error?e.message:"Those cards cannot be laid off there.");}return;}
   try{act(()=>layOff(game,id,handSel),{type:"layoff",meldId:id,cardIds:handSel});}catch(e){setSelectedMeld(id);setError(e instanceof Error?e.message:"Those cards cannot be laid off there.");}
 }
 function getInsertionIndex(clientX:number,cardId:string){
   const remaining=hand.filter(card=>card.id!==cardId);
   const nodes=handContainerRef.current?.querySelectorAll<HTMLElement>("[data-hand-card]");
   if(!nodes)return remaining.length;
   for(let i=0;i<nodes.length;i++){
     const rect=nodes[i].getBoundingClientRect();
     if(clientX<rect.left+rect.width/2)return i;
   }
   return remaining.length;
 }
 function rememberHandPositions(){
   const positions=new Map<string,DOMRect>();
   handContainerRef.current?.querySelectorAll<HTMLElement>("[data-hand-card]").forEach(node=>{
     const id=node.dataset.handCard;
     if(id)positions.set(id,node.getBoundingClientRect());
   });
   flipPositions.current=positions;
 }
 function handleHandPointerDown(cardId:string,event:ReactPointerEvent<HTMLDivElement>){
   if(event.button!==0&&event.pointerType==="mouse")return;
   dragSession.current={cardId,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,active:false};
   event.currentTarget.setPointerCapture(event.pointerId);
 }
 function handleHandPointerMove(event:ReactPointerEvent<HTMLDivElement>){
   const session=dragSession.current;
   if(!session||session.pointerId!==event.pointerId)return;
   if(!session.active){
     if(Math.hypot(event.clientX-session.startX,event.clientY-session.startY)<5)return;
     session.active=true;
     if(dealAnimationTimer.current!==null)window.clearTimeout(dealAnimationTimer.current);
     dealAnimationTimer.current=null;
     setDealAnimationIds([]);
     skipNextHandClick.current=true;
   }
   const index=getInsertionIndex(event.clientX,session.cardId);
   if(!(dragPreview?.cardId===session.cardId&&dragPreview.index===index))rememberHandPositions();
   setDragPreview({cardId:session.cardId,x:event.clientX,y:event.clientY,index});
 }
 function cancelHandFlipAnimations(){
   flipFrameIds.current.forEach(id=>window.cancelAnimationFrame(id));
   flipFrameIds.current=[];
   handContainerRef.current?.querySelectorAll<HTMLElement>("[data-hand-card]").forEach(node=>{
     node.style.removeProperty("transition");
     node.style.removeProperty("transform");
   });
 }
 function handleHandPointerUp(event:ReactPointerEvent<HTMLDivElement>){
   const session=dragSession.current;
   if(!session||session.pointerId!==event.pointerId)return;
   cancelHandFlipAnimations();
   if(session.active&&dragPreview&&game){
     rememberHandPositions();
     const next=structuredClone(game);
     const player=mode==="online"&&online.identity?next.players.find(item=>item.id===online.identity?.playerId):next.players[next.turnIndex];
     const from=player?.hand.findIndex(card=>card.id===session.cardId)??-1;
     if(player&&from>=0){
       const [card]=player.hand.splice(from,1);
       player.hand.splice(Math.max(0,Math.min(dragPreview.index,player.hand.length)),0,card);
       if(mode==="online")onlineHandOrder.current.set(player.id,player.hand.map(item=>item.id));
       setGame(next);
       playDealAnimation([session.cardId]);
     }
   }
   dragSession.current=null;
   setDragPreview(null);
   if(session.active)window.setTimeout(()=>{skipNextHandClick.current=false;},0);
 }
 function handleHandPointerCancel(){
   cancelHandFlipAnimations();
   dragSession.current=null;
   setDragPreview(null);
 }
 useLayoutEffect(()=>{
   if(!dragPreview){
     flipFrameIds.current.forEach(id=>window.cancelAnimationFrame(id));
     flipFrameIds.current=[];
     handContainerRef.current?.querySelectorAll<HTMLElement>("[data-hand-card]").forEach(node=>{
       node.style.removeProperty("transition");
       node.style.removeProperty("transform");
     });
     flipPositions.current=null;
     return;
   }
   const previous=flipPositions.current;
   if(!previous)return;
   const nodes=handContainerRef.current?.querySelectorAll<HTMLElement>("[data-hand-card]");
   nodes?.forEach(node=>{
     const id=node.dataset.handCard;
     const before=id?previous.get(id):undefined;
     if(!before)return;
     const after=node.getBoundingClientRect();
     const dx=before.left-after.left,dy=before.top-after.top;
     if(Math.abs(dx)<1&&Math.abs(dy)<1)return;
     node.style.transition="none";
     node.style.transform=`translate(${dx}px, ${dy}px)`;
     const frame=window.requestAnimationFrame(()=>{
       node.style.removeProperty("transition");
       node.style.removeProperty("transform");
     });
     flipFrameIds.current.push(frame);
   });
   flipPositions.current=null;
 },[dragPreview?.index,dragPreview?.cardId]);

 if(animationPage)return <main className="app-shell dummy-shell animation-gallery"><header className="topbar"><a className="brand" href="/" onClick={e=>{e.preventDefault();history.pushState({},"","/");setAnimationPage(false);}}><span className="brand-mark">D</span><span>dummy<span className="brand-light">club</span></span></a><span className="table-status">ANIMATION GALLERY</span></header><section className="page-heading"><p className="eyebrow">THE LITTLE THEATRE OF MISFORTUNE</p><h1>Bonus animations.</h1><p className="subtitle">A preview of every status celebration and penalty.</p></section><div className="animation-gallery-grid">{STATUS_ANIMATIONS.map(key=><div className="animation-demo" key={key}><div className={`bonus-animation ${key}`}><span>{STATUS_LABELS[key]}</span><span className="bonus-amount">{BONUS_TEXT[key]??""}</span></div><strong>{STATUS_LABELS[key]}</strong><small>{key==="darkFlushKnock"?"A prismatic eclipse.":key==="flushKnock"?"A saturated rainbow sweep.":key==="stupid"?"A brief, tragic wobble.":"A crisp burst of light and card-like motion."}</small></div>)}</div><footer className="footer"><a href="/" onClick={e=>{e.preventDefault();history.pushState({},"","/");setAnimationPage(false);}}>← Back to the table</a></footer></main>;
 if(!game)return <main className="app-shell dummy-shell">
 <header className="topbar"><a className="brand" href="/"><span className="brand-mark">D</span><span>dummy<span className="brand-light">club</span></span></a><a className="text-button" href="/animations" onClick={e=>{e.preventDefault();history.pushState({},"","/animations");setAnimationPage(true);}}>Animation gallery ↗</a><span className="table-status"><i/> {mode==="online"?"ONLINE TABLE":"RULES PROTOTYPE"}</span></header>
 <section className="setup-screen">
  <div className="setup-copy"><p className="eyebrow">A RUMMY VARIANT</p><h1>Gather round.<br/>Let's play Dummy.</h1><p className="subtitle">A little strategy, a little greed, and the occasional unfortunate card.</p></div>
  <div className="setup-card">
   {mode==="local"?<>
    <p className="eyebrow">LOCAL TABLE</p>
    <label className="setup-label">Number of players</label><div className="player-count-options">{[2,3,4].map(n=><button key={n} className={count===n?"count-option active":"count-option"} onClick={()=>setCount(n)}><strong>{n}</strong><span>players</span></button>)}</div>
    <p className="setup-hint">{count===2?11:count===3?9:7} cards dealt to each player</p>
    <div className="name-fields">{names.slice(0,count).map((name,i)=><label className="setup-label" key={i}>Player {i+1}<input value={name} maxLength={18} onChange={e=>setNames(a=>a.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
    <button className="primary-button start-button" onClick={begin}>Shuffle & deal <span>→</span></button>
    <button className="secondary-action" style={{width:"100%",marginTop:10}} onClick={()=>{setGame(null);setMode("online");}}>Play online <span>↗</span></button>
    <p className="local-note">Local pass-and-play. Keep other players from peeking at your hand.</p>
   </>:<>
    <p className="eyebrow">ONLINE MULTIPLAYER</p>
    <label className="setup-label">Your player name<input value={onlineName} maxLength={18} onChange={e=>setOnlineName(e.target.value)}/></label>
    <div className="connection-note"><i className={online.connected?"connected":""}/>{online.connected?"Connected to multiplayer server":"Connecting to multiplayer server…"}</div>
    {online.room?<>
      <div className="room-code-card"><span>ROOM CODE</span><strong>{online.room.code}</strong><button className="text-button" onClick={()=>navigator.clipboard?.writeText(online.room!.code)}>Copy code</button></div>
      <div className="room-player-list">{online.room.players.map((p,i)=><div className="room-player" key={p.playerId}><span className="player-color-dot" style={{background:PLAYER_COLORS[i%PLAYER_COLORS.length]}}/><strong>{p.name}</strong><span>{p.playerId===online.room?.hostPlayerId?"HOST":""}</span><i className={p.connected?"connected":""}/></div>)}</div>
      <p className="setup-hint">{online.room.players.length}/4 players · Share the code to invite others.</p>
      {online.room.hostPlayerId===online.identity?.playerId?<button className="primary-button start-button" disabled={online.room.players.length<2||!online.room.players.every(p=>p.connected)} onClick={begin}>Start game <span>→</span></button>:<p className="local-note">Waiting for the host to start the game…</p>}
      <button className="text-button" style={{marginTop:12}} onClick={()=>{online.leaveRoom();}}>Leave room</button>
    </>:<>
      <button className="primary-button start-button" disabled={!online.connected} onClick={()=>online.createRoom(onlineName)}>Create a room <span>→</span></button>
      <div className="room-join"><label className="setup-label">Have a room code?<input value={joinCode} maxLength={5} placeholder="ABCDE" onChange={e=>setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))}/></label><button className="secondary-action" disabled={!online.connected||joinCode.length!==5} onClick={()=>online.joinRoom(joinCode,onlineName)}>Join room</button></div>
    </>}
    {online.error&&<div className="game-error" role="alert">{online.error}</div>}
    <button className="text-button" style={{marginTop:16}} onClick={()=>{online.leaveRoom();setMode("local");}}>← Back to local game</button>
   </>}
  </div>
 </section>
 <footer className="footer"><span>DUMMY CLUB · {mode==="online"?"ONLINE MULTIPLAYER":"RULES PROTOTYPE"}</span><span>52 CARDS · 2–4 PLAYERS</span></footer>
 </main>;
 const crownInRow=game.crownCardId!==undefined;
 const playerPositions=["field-top-left","field-top-right","field-bottom-left","field-bottom-right"];
 const visibleHand=hand.filter(card=>card.id!==dragPreview?.cardId);
 let visibleIndex=0;
 const handCardNodes=hand.map(card=>{
   const isDragged=dragPreview?.cardId===card.id;
   const index=visibleIndex;
   if(!isDragged)visibleIndex+=1;
   return <Fragment key={card.id}>{!isDragged&&dragPreview?.index===index&&<div className="hand-drop-slot" aria-hidden="true"/>}<div className={`hand-card-wrap ${isDragged?"drag-source-hidden":""} ${dealAnimationIds.includes(card.id)?"deal-in":""}`} data-hand-card={isDragged?undefined:card.id} onPointerDown={e=>handleHandPointerDown(card.id,e)} onClick={()=>{if(!isMyTurn)return;if(skipNextHandClick.current){skipNextHandClick.current=false;return;}toggle(handSel,setHandSel,card.id);}}><CardView card={card} selected={handSel.includes(card.id)}/></div></Fragment>;
 });
 return <main className={`app-shell dummy-shell ${darkMode?"dark-mode-active":""}`}>
 <header className="topbar"><a className="brand" href="/" onClick={e=>{e.preventDefault();setGame(null);}}><span className="brand-mark">D</span><span>dummy<span className="brand-light">club</span></span></a><div className="topbar-right"><a className="text-button" href="/animations" onClick={e=>{e.preventDefault();history.pushState({},"","/animations");setAnimationPage(true);}}>Animation gallery ↗</a><span className="table-status"><i/> {game.status==="finished"?"GAME FINISHED":darkMode?"DARK SIMULATION":"TABLE IN PLAY"}</span><button className="icon-button" disabled={mode==="online"&&game.status==="playing"} onClick={()=>{if(mode==="online"){online.leaveRoom();setMode("local");}setGame(null);}}>↻</button></div></header>
 <section className="page-heading game-title-row"><div><p className="eyebrow">THE PRIVATE TABLE</p><h1>Dummy.</h1><p className="subtitle">{game.status==="finished"?(game.endReason==="knock"?"A player knocked.":"The draw deck ran out."):`${current?.name}'s turn · ${game.phase==="phase1"?"Phase 1 · Draw":"Phase 2 · Play"}`}</p></div><div className="round-chip"><span className="round-dot"/>{game.players.length} PLAYERS <b>{game.deck.length} IN DECK</b></div></section>
 <section className="dummy-layout"><div className="table-column">
 <div className="table-stage">
 {game.players.map((p,i)=><div key={p.id} className={`stage-field ${playerPositions[i]}`}><PlayerField player={p} players={game.players} game={game} selectedMeld={selectedMeld} onSelectMeld={chooseMeld} animation={bonusAnimation?.playerId===p.id?bonusAnimation.key:null} simulatedCardIds={darkActions.flatMap(action=>action.cardIds)}/></div>)}
 <div className="felt-table dummy-felt"><div className="table-grain"/>
 <div className="table-center dummy-piles"><div className="pile-group"><span className="pile-label">DRAW DECK</span><button className="deck-button" disabled={!isMyTurn||game.phase!=="phase1"||game.status!=="playing"||game.deck.length===0} onClick={()=>act(()=>drawFromDeck(game),{type:"draw"})}><CardBack/><span className="deck-count">{game.deck.length}</span></button></div><div className="table-divider"><span className={crownInRow?"crown-marker":"empty-crown-marker"}>{crownInRow?"♛":"✦"}</span></div><div className="pile-group discard-pile-group"><span className="pile-label">DISCARD ROW · LEFT → RIGHT</span><div className="discard-row">{game.discardRow.map(card=><div className="discard-card-wrap" key={card.id}><CardView card={card} compact selected={rowSel.includes(card.id)} onClick={()=>isMyTurn&&game.phase==="phase1"&&toggle(rowSel,setRowSel,card.id)}/></div>)}{game.discardRow.length===0&&<span className="empty-row">The discard row is empty.</span>}</div></div></div>
 <div className="table-caption">{crownInRow?"♛ THE CROWN IS STILL IN THE DISCARD ROW":"✦ THE CROWN HAS BEEN CLAIMED"}</div></div>
 </div>
 <section className="hand-panel dummy-hand-panel"><div className="hand-heading"><div><p className="eyebrow">{isMyTurn?"YOUR HAND":"YOUR HAND"} · {localPlayer?.name.toUpperCase()}</p><h2>Your hand <span className="hand-count">{hand.length}</span></h2></div><div className="hand-actions"><button className="text-button" onClick={()=>setHandSel([])} disabled={!handSel.length}>Clear selection</button></div></div><div ref={handContainerRef} className={`hand-cards dummy-hand-cards ${dragPreview?"is-reordering":""}`} onPointerMove={handleHandPointerMove} onPointerUp={handleHandPointerUp} onPointerCancel={handleHandPointerCancel}>{handCardNodes}{dragPreview&&dragPreview.index===visibleHand.length&&<div className="hand-drop-slot" aria-hidden="true"/>}{hand.length===0&&<div className="empty-hand">No cards in hand.</div>}{dragPreview&&<div className="hand-drag-ghost" style={{left:dragPreview.x,top:dragPreview.y}}><CardView card={hand.find(card=>card.id===dragPreview.cardId)!} selected={handSel.includes(dragPreview.cardId)}/></div>}</div><div className="hand-footer"><span>{handSel.length} hand card{handSel.length===1?"":"s"} selected</span><span>Drag cards to rearrange your hand.</span></div></section>
 {(error||online.error)&&<div className="game-error" role="alert">⚠ {error||online.error}</div>}
 {game.status==="playing"?<section className="action-bar">{game.phase==="phase1"?<><div className="action-instructions"><strong>Phase 1 · Draw</strong><span>{isMyTurn?"Draw one card, or meld using your hand and the discard row.":`Waiting for ${current?.name} to draw or pick up.`}</span></div><button className="secondary-action" disabled={!handSel.length||!rowSel.length} onClick={pickup}>Pick up & meld <span>↗</span></button></>:<><div className="action-instructions"><strong>Phase 2 · Play</strong><span>{!isMyTurn?`Waiting for ${current?.name} to play.`:darkMode?"DARK SIMULATION · Only a successful Knock commits these actions.":locked?"Darkness: enter Dark Mode to attempt a simulated Knock.":"Meld selected cards, or select a meld to lay them off. Then discard one card."}</span></div><div className="action-buttons">{locked&&!darkMode&&isMyTurn&&<button className="secondary-action dark-mode-button" onClick={enterDarkMode}>☾ Enter Dark Mode</button>}{darkMode&&<button className="secondary-action" onClick={cancelDarkMode}>Cancel simulation</button>}<button className="secondary-action" disabled={!canMeld} onClick={meld}>Meld selected</button><button className="discard-button end-turn-button" disabled={!canDiscard||(darkMode&&hand.length!==1)} onClick={discard}>{darkMode?"Dark Knock":"Discard & end turn"} <span>→</span></button></div></>}</section>:<section className="score-panel"><p className="eyebrow">FINAL SCORES</p><h2>The game is over.</h2><div className="score-list">{game.players.map(p=>{
   const handPoints=p.hand.reduce((sum,card)=>sum+cardScore(card),0);
   const fieldPoints=game.melds.reduce((sum,m)=>sum+m.cards.reduce((inner,card)=>inner+(m.laidOffBy[card.id]===p.id?cardScore(card):!m.laidOffBy[card.id]&&m.ownerId===p.id?cardScore(card):0),0),0);
   const penaltyTotal=["greedyLayOffAssist","layOffDiscard","fullDiscard","stupid","crownAssist","greedyAssist"].reduce((sum,key)=>sum+(p.penalties?.[key as keyof NonNullable<Player["penalties"]>]??(p.status[key as keyof Player["status"]]?1:0)),0);
   const bonus=(p.status.crowned?50:0)+(p.status.layOffEnd?50:0)+(p.status.greedyEnd?50:0)+(p.status.knock?50:0)-50*penaltyTotal;
   return <div className="score-row" key={p.id}><div className="score-player"><strong style={{color:colorFor(game.players,p.id)}}>{p.name}</strong><span>Hand −{handPoints} · Field +{fieldPoints} · Net bonuses {bonus>=0?"+":""}{bonus}{p.status.darkness?" · Darkness ×2":""}{p.status.darkKnock?" · Dark Knock ×2":""}{p.status.flushKnock?" · Flush Knock ×2":""}{p.status.darkFlushKnock?" · Dark Flush Knock ×4":""}</span><div className="score-hand-cards"><strong>Cards left in hand ({p.hand.length})</strong><div>{p.hand.map(card=><CardView key={card.id} card={card} compact/>)}</div></div><Status player={p}/></div><b className={(scores?.[p.id]??0)>=0?"positive-score":"negative-score"}>{scores?.[p.id]??0}</b></div>;
 })}</div><button className="primary-button start-button" onClick={()=>{if(mode==="online"){online.leaveRoom();setMode("local");}setGame(null);}}>Play another game <span>→</span></button></section>}
 </div></section>
 <footer className="footer"><span>DUMMY CLUB · RULES PROTOTYPE</span><span>THE CROWN TRAVELS WITH ITS CARD</span></footer></main>;
}
