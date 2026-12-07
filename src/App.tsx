import { useMemo, useState } from "react";
import type { CSSProperties, DragEvent } from "react";
import { calculateScores, cardScore, discardFromHand, drawFromDeck, isGreedyCard, isValidMeld, layOff, meldFromHand, pickUpDiscardMeld, startGame } from "./game/rules";
import type { Card, GameState, Meld, Player } from "./game/types";

const PLAYER_COLORS = ["#b86b50", "#5e83a6", "#78945f", "#a17bb1"];
const colorFor = (players: Player[], playerId: string) => PLAYER_COLORS[Math.max(0, players.findIndex(p => p.id === playerId)) % PLAYER_COLORS.length];

function CardView({ card, selected=false, onClick, compact=false, draggable=false, onDragStart, onDragOver, onDrop }: {
  card:Card; selected?:boolean; onClick?:()=>void; compact?:boolean; draggable?:boolean;
  onDragStart?:(event:DragEvent<HTMLButtonElement>)=>void;
  onDragOver?:(event:DragEvent<HTMLButtonElement>)=>void;
  onDrop?:(event:DragEvent<HTMLButtonElement>)=>void;
}) {
  const red=card.suit==="♥"||card.suit==="♦";
  return <button type="button" aria-label={`${card.rank} of ${card.suit}`} draggable={draggable} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onClick={onClick} className={`playing-card ${red?"red":"black"} ${selected?"selected":""} ${isGreedyCard(card)?"greedy-card":""} ${compact?"compact-card":""}`}>
    <span className="card-corner"><strong>{card.rank}</strong><span>{card.suit}</span></span><span className="card-center">{card.suit}</span><span className="card-corner inverted"><strong>{card.rank}</strong><span>{card.suit}</span></span>
  </button>;
}
function CardBack(){return <div className="card-back"><div className="card-back-inner"><span className="back-mark">D</span></div></div>;}
function Status({player}:{player:Player}) {
  const s=player.status;
  return <div className="status-pills">{s.darkness&&<span className="status-pill darkness">☾ Darkness</span>}{s.crowned&&<span className="status-pill crowned">♛ Crowned</span>}{s.layOffEnd&&<span className="status-pill buff">↗ Lay-Off End</span>}{s.greedyEnd&&<span className="status-pill buff">✦ Greedy End</span>}{s.knock&&<span className="status-pill buff">♜ Knock</span>}</div>;
}
function MeldView({meld,players,selected,onSelect}:{meld:Meld;players:Player[];selected:boolean;onSelect:()=>void}) {
  const owner=players.find(p=>p.id===meld.ownerId);
  return <div role="button" tabIndex={0} className={`meld-group ${selected?"target-selected":""}`} style={{"--owner-color":colorFor(players,meld.ownerId)} as CSSProperties} onClick={onSelect} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect();}}} aria-label={`Select ${owner?.name} meld as a lay-off target`}>
    <span className="meld-meta"><strong>{owner?.name} · {meld.kind}</strong><span>{meld.cards.length} cards</span></span>
    <span className="meld-cards">{meld.cards.map(card=>{
      const contributor=meld.laidOffBy[card.id];
      return <span className="meld-card" key={card.id} style={contributor?{"--contributor-color":colorFor(players,contributor)} as CSSProperties:undefined}>
        <CardView card={card} compact/>
        {contributor&&<span className="layoff-credit" title={`Laid off by ${players.find(p=>p.id===contributor)?.name??"another player"}`}>↗</span>}
      </span>;
    })}</span>
  </div>;
}
function PlayerField({player,players,game,selectedMeld,onSelectMeld}:{player:Player;players:Player[];game:GameState;selectedMeld:string|null;onSelectMeld:(id:string)=>void}) {
  const melds=game.melds.filter(m=>m.ownerId===player.id);
  const color=colorFor(players,player.id);
  return <section className="player-field" style={{"--player-color":color} as CSSProperties}>
    <div className="meld-player-name"><span className="player-color-dot"/><strong>{player.name}</strong><span className="field-hand-count">{player.hand.length} cards</span><Status player={player}/></div>
    <div className="player-melds">{melds.map(m=><MeldView key={m.id} meld={m} players={players} selected={selectedMeld===m.id} onSelect={()=>onSelectMeld(m.id)}/ >)}{melds.length===0&&<span className="no-melds">No melds yet</span>}</div>
  </section>;
}
export default function App(){
 const [count,setCount]=useState(2);
 const [names,setNames]=useState(["Player 1","Player 2","Player 3","Player 4"]);
 const [game,setGame]=useState<GameState|null>(null);
 const [handSel,setHandSel]=useState<string[]>([]);
 const [rowSel,setRowSel]=useState<string[]>([]);
 const [selectedMeld,setSelectedMeld]=useState<string|null>(null);
 const [draggedCard,setDraggedCard]=useState<string|null>(null);
 const [error,setError]=useState("");
 const current=game?.players[game.turnIndex];
 const hand=current?.hand??[];
 const selected=hand.filter(c=>handSel.includes(c.id));
 const scores=useMemo(()=>game?.status==="finished"&&game?calculateScores(game):null,[game]);
 const locked=!!current?.status.darkness;
 const canMeld=!!game&&game.phase==="phase2"&&!locked&&isValidMeld(selected)&&hand.length>selected.length;
 const canDiscard=game?.phase==="phase2"&&handSel.length===1;
 function act(fn:()=>GameState){try{setGame(fn());setError("");setHandSel([]);setRowSel([]);setSelectedMeld(null);}catch(e){setError(e instanceof Error?e.message:"Invalid action.");}}
 function begin(){try{setGame(startGame(names.slice(0,count)));setHandSel([]);setRowSel([]);setSelectedMeld(null);setError("");}catch(e){setError(e instanceof Error?e.message:"Could not start.");}}
 function toggle(list:string[],set:(v:string[])=>void,id:string){set(list.includes(id)?list.filter(x=>x!==id):[...list,id]);setError("");}
 function pickup(){if(game)act(()=>pickUpDiscardMeld(game,handSel,rowSel));}
 function meld(){if(game)act(()=>meldFromHand(game,handSel));}
 function discard(){if(game&&handSel.length===1)act(()=>discardFromHand(game,handSel[0]));}
 function chooseMeld(id:string){
   if(!game||game.phase!=="phase2"||locked||game.status!=="playing")return;
   if(!handSel.length){setSelectedMeld(selectedMeld===id?null:id);return;}
   try{act(()=>layOff(game,id,handSel));}catch(e){setSelectedMeld(id);setError(e instanceof Error?e.message:"Those cards cannot be laid off there.");}
 }
 function reorderHand(fromId:string,toId:string){
   if(!game||!current||fromId===toId)return;
   const next=structuredClone(game);
   const player=next.players[next.turnIndex];
   const from=player.hand.findIndex(c=>c.id===fromId),to=player.hand.findIndex(c=>c.id===toId);
   if(from<0||to<0)return;
   const [card]=player.hand.splice(from,1);player.hand.splice(to,0,card);setGame(next);
 }
 function handCardDragStart(id:string){return (event:DragEvent<HTMLButtonElement>)=>{setDraggedCard(id);event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",id);};}
 function handCardDrop(id:string){return (event:DragEvent<HTMLButtonElement>)=>{event.preventDefault();const from=draggedCard||event.dataTransfer.getData("text/plain");if(from)reorderHand(from,id);setDraggedCard(null);};}
 if(!game)return <main className="app-shell dummy-shell"><header className="topbar"><a className="brand" href="/"><span className="brand-mark">D</span><span>dummy<span className="brand-light">club</span></span></a><span className="table-status"><i/> RULES PROTOTYPE</span></header><section className="setup-screen"><div className="setup-copy"><p className="eyebrow">A RUMMY VARIANT</p><h1>Gather round.<br/>Let's play Dummy.</h1><p className="subtitle">A little strategy, a little greed, and the occasional unfortunate card.</p></div><div className="setup-card"><p className="eyebrow">SET UP THE TABLE</p><label className="setup-label">Number of players</label><div className="player-count-options">{[2,3,4].map(n=><button key={n} className={count===n?"count-option active":"count-option"} onClick={()=>setCount(n)}><strong>{n}</strong><span>players</span></button>)}</div><p className="setup-hint">{count===2?11:count===3?9:7} cards dealt to each player</p><div className="name-fields">{names.slice(0,count).map((name,i)=><label className="setup-label" key={i}>Player {i+1}<input value={name} maxLength={18} onChange={e=>setNames(a=>a.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div><button className="primary-button start-button" onClick={begin}>Shuffle & deal <span>→</span></button><p className="local-note">Local pass-and-play prototype. Keep other players from peeking at your hand.</p></div></section><footer className="footer"><span>DUMMY CLUB · RULES PROTOTYPE</span><span>52 CARDS · 2–4 PLAYERS</span></footer></main>;
 const crownInRow=game.discardRow.some(card=>card.hasCrown);
 const playerPositions=["field-top-left","field-top-right","field-bottom-left","field-bottom-right"];
 return <main className="app-shell dummy-shell">
 <header className="topbar"><a className="brand" href="/" onClick={e=>{e.preventDefault();setGame(null);}}><span className="brand-mark">D</span><span>dummy<span className="brand-light">club</span></span></a><div className="topbar-right"><span className="table-status"><i/> {game.status==="finished"?"GAME FINISHED":"TABLE IN PLAY"}</span><button className="icon-button" onClick={()=>setGame(null)}>↻</button></div></header>
 <section className="page-heading game-title-row"><div><p className="eyebrow">THE PRIVATE TABLE</p><h1>Dummy.</h1><p className="subtitle">{game.status==="finished"?(game.endReason==="knock"?"A player knocked.":"The draw deck ran out."):`${current?.name}'s turn · ${game.phase==="phase1"?"Phase 1 · Draw":"Phase 2 · Play"}`}</p></div><div className="round-chip"><span className="round-dot"/>{game.players.length} PLAYERS <b>{game.deck.length} IN DECK</b></div></section>
 <section className="dummy-layout"><div className="table-column">
 <div className="table-stage">
 {game.players.map((p,i)=><div key={p.id} className={`stage-field ${playerPositions[i]}`}><PlayerField player={p} players={game.players} game={game} selectedMeld={selectedMeld} onSelectMeld={chooseMeld}/></div>)}
 <div className="felt-table dummy-felt"><div className="table-grain"/>
 <div className="table-center dummy-piles"><div className="pile-group"><span className="pile-label">DRAW DECK</span><button className="deck-button" disabled={game.phase!=="phase1"||game.status!=="playing"||game.deck.length===0} onClick={()=>act(()=>drawFromDeck(game))}><CardBack/><span className="deck-count">{game.deck.length}</span></button></div><div className="table-divider"><span className={crownInRow?"crown-marker":"empty-crown-marker"}>{crownInRow?"♛":"✦"}</span></div><div className="pile-group discard-pile-group"><span className="pile-label">DISCARD ROW · LEFT → RIGHT</span><div className="discard-row">{game.discardRow.map(card=><div className="discard-card-wrap" key={card.id}><CardView card={card} compact selected={rowSel.includes(card.id)} onClick={()=>game.phase==="phase1"&&toggle(rowSel,setRowSel,card.id)}/></div>)}{game.discardRow.length===0&&<span className="empty-row">The discard row is empty.</span>}</div></div></div>
 <div className="table-caption">{crownInRow?"♛ THE CROWN IS STILL IN THE DISCARD ROW":"✦ THE CROWN HAS BEEN CLAIMED"}</div></div>
 </div>
 <section className="hand-panel dummy-hand-panel"><div className="hand-heading"><div><p className="eyebrow">CURRENT PLAYER · {current?.name.toUpperCase()}</p><h2>Your hand <span className="hand-count">{hand.length}</span></h2></div><div className="hand-actions"><button className="text-button" onClick={()=>setHandSel([])} disabled={!handSel.length}>Clear selection</button></div></div><div className="hand-cards dummy-hand-cards">{hand.map((card,i)=><div className={`hand-card-wrap ${draggedCard===card.id?"dragging":""}`} key={card.id} style={{animationDelay:`${i*35}ms`}}><CardView card={card} selected={handSel.includes(card.id)} draggable onDragStart={handCardDragStart(card.id)} onDragOver={e=>e.preventDefault()} onDrop={handCardDrop(card.id)} onClick={()=>toggle(handSel,setHandSel,card.id)}/></div>)}{hand.length===0&&<div className="empty-hand">No cards in hand.</div>}</div><div className="hand-footer"><span>{handSel.length} hand card{handSel.length===1?"":"s"} selected</span><span>Drag cards to rearrange your hand.</span></div></section>
 {error&&<div className="game-error" role="alert">⚠ {error}</div>}
 {game.status==="playing"?<section className="action-bar">{game.phase==="phase1"?<><div className="action-instructions"><strong>Phase 1 · Draw</strong><span>Draw one card, or meld using your hand and the discard row.</span></div><button className="secondary-action" disabled={!handSel.length||!rowSel.length} onClick={pickup}>Pick up & meld <span>↗</span></button></>:<><div className="action-instructions"><strong>Phase 2 · Play</strong><span>{locked?"Darkness: you may only discard.":"Meld selected cards, or select a meld to lay them off. Then discard one card."}</span></div><div className="action-buttons"><button className="secondary-action" disabled={!canMeld} onClick={meld}>Meld selected</button><button className="discard-button end-turn-button" disabled={!canDiscard} onClick={discard}>Discard & end turn <span>→</span></button></div></>}</section>:<section className="score-panel"><p className="eyebrow">FINAL SCORES</p><h2>The game is over.</h2><div className="score-list">{game.players.map(p=>{
   const handPoints=p.hand.reduce((sum,card)=>sum+cardScore(card),0);
   const fieldPoints=game.melds.reduce((sum,m)=>sum+m.cards.reduce((inner,card)=>inner+(m.laidOffBy[card.id]===p.id?cardScore(card):!m.laidOffBy[card.id]&&m.ownerId===p.id?cardScore(card):0),0),0);
   const bonus=(p.status.crowned?50:0)+(p.status.layOffEnd?50:0)+(p.status.greedyEnd?50:0)+(p.status.knock?50:0);
   return <div className="score-row" key={p.id}><div className="score-player"><strong style={{color:colorFor(game.players,p.id)}}>{p.name}</strong><span>Hand −{handPoints} · Field +{fieldPoints} · Bonuses +{bonus}{p.status.darkness?" · Darkness ×2":""}</span><Status player={p}/></div><b className={(scores?.[p.id]??0)>=0?"positive-score":"negative-score"}>{scores?.[p.id]??0}</b></div>;
 })}</div><button className="primary-button start-button" onClick={()=>setGame(null)}>Play another game <span>→</span></button></section>}
 </div></section>
 <footer className="footer"><span>DUMMY CLUB · RULES PROTOTYPE</span><span>THE CROWN TRAVELS WITH ITS CARD</span></footer></main>;
}
