import { SUITS, RANKS, emptyStatus } from "./types";
import type { AssistDiscard, Card, GameState, Meld, Player, Rank, Suit } from "./types";
const rankValue:Record<Rank,number>={"2":2,"3":3,"4":4,"5":5,"6":6,"7":7,"8":8,"9":9,"10":10,J:11,Q:12,K:13,A:14};
export function cardScore(card:Card):number {
 if(isGreedyCard(card))return 50;if(card.rank==="A")return 15;return rankValue[card.rank]>=10?10:5;
}
export function isGreedyCard(card:Card):boolean{return(card.rank==="Q"&&card.suit==="♠")||(card.rank==="2"&&card.suit==="♣");}
export function shuffle<T>(items:T[],random:()=>number=Math.random):T[]{const r=[...items];for(let i=r.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}return r;}
export function createDeck():Card[]{return SUITS.flatMap(suit=>RANKS.map(rank=>({id:`${suit}-${rank}`,suit,rank})));}
export function isValidMeld(cards:Card[]):boolean {
 if(cards.length<3||new Set(cards.map(c=>c.id)).size!==cards.length)return false;
 if(cards.every(c=>c.rank===cards[0].rank))return new Set(cards.map(c=>c.suit)).size===cards.length;
 if(!cards.every(c=>c.suit===cards[0].suit))return false;
 const v=cards.map(c=>rankValue[c.rank]).sort((a,b)=>a-b);return v.every((n,i)=>i===0||n===v[i-1]+1);
}
export function canAddToMeld(m:Meld,cards:Card[]):boolean{return cards.length>0&&new Set([...m.cards,...cards].map(c=>c.id)).size===m.cards.length+cards.length&&isValidMeld([...m.cards,...cards]);}
function sortCards(cards:Card[]):Card[]{return [...cards].sort((a,b)=>rankValue[a.rank]-rankValue[b.rank]||SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit));}
function handSize(n:number):number{return n===2?11:n===3?9:7;}
export function startGame(names:string[],random:()=>number=Math.random):GameState {
 if(names.length<2||names.length>4)throw new Error("Dummy requires 2 to 4 players.");
 const deck=shuffle(createDeck(),random),size=handSize(names.length);
 const players:Player[]=names.map((name,i)=>({id:`player-${i+1}`,name:name.trim()||`Player ${i+1}`,hand:[],status:emptyStatus()}));
 for(let r=0;r<size;r++)for(const p of players)p.hand.push(deck.pop()!);
 const crown=deck.pop()!,turnIndex=Math.floor(random()*players.length);
 return {players,deck,discardRow:[crown],crownCardId:crown.id,melds:[],turnIndex,phase:"phase1",status:"playing",message:`${players[turnIndex].name} goes first.`,assistDiscards:[],assistUsedThisTurn:false,currentTurnMeldIds:[]};
}
function current(s:GameState):Player{return s.players[s.turnIndex];}
type PenaltyKey = "greedyLayOffAssist"|"layOffDiscard"|"fullDiscard"|"stupid"|"crownAssist"|"greedyAssist";
function addPenalty(player:Player,key:PenaltyKey):void {
 const previous=player.penalties?.[key]??(player.status[key]?1:0);
 player.status[key]=true;
 player.penalties??={};
 player.penalties[key]=previous+1;
}
function penaltyCount(player:Player,key:PenaltyKey):number {
 return player.penalties?.[key]??(player.status[key]?1:0);
}

function requirePhase(s:GameState,p:GameState["phase"]):void{if(s.status!=="playing")throw new Error("The game has already ended.");if(s.phase!==p)throw new Error(`This action is only available during ${p}.`);}
function getCards(hand:Card[],ids:string[]):Card[]{if(!ids.length||new Set(ids).size!==ids.length)throw new Error("Select one or more different cards.");const cards=ids.map(id=>hand.find(c=>c.id===id));if(cards.some(c=>!c))throw new Error("One or more selected cards are not in your hand.");return cards as Card[];}
function remove(hand:Card[],ids:string[]):Card[]{const set=new Set(ids);return hand.filter(c=>!set.has(c.id));}
function end(s:GameState,reason:GameState["endReason"]):void{s.status="finished";s.phase="finished";s.endReason=reason;s.message=reason==="knock"?"A player has gone out. The game is over.":"The draw deck is empty. The game is over.";}
export function drawFromDeck(s:GameState):GameState{requirePhase(s,"phase1");if(!s.deck.length)throw new Error("The draw deck is empty.");const n=structuredClone(s);current(n).hand.push(n.deck.pop()!);n.phase="phase2";n.message=`${current(n).name} drew from the deck.`;return n;}
export function pickUpDiscardMeld(s:GameState,handIds:string[],discardIds:string[]):GameState {
 requirePhase(s,"phase1");if(!discardIds.length)throw new Error("A discard pickup must use at least one card from the discard row.");
 const p=current(s),hand=getCards(p.hand,handIds),discard=getCards(s.discardRow,discardIds),meldCards=[...hand,...discard];
 if(!hand.length||!isValidMeld(meldCards))throw new Error("Those cards do not form a valid meld using at least one hand card.");
 const n=structuredClone(s),np=current(n),left=Math.min(...discard.map(c=>n.discardRow.findIndex(x=>x.id===c.id))),collected=n.discardRow.slice(left),meldIds=new Set(meldCards.map(c=>c.id)),used=collected.filter(c=>meldIds.has(c.id)),extras=collected.filter(c=>!meldIds.has(c.id));
 if(np.hand.length-hand.length+extras.length<1)throw new Error("You must keep at least one card in your hand after picking up.");
 np.hand=remove(np.hand,handIds);np.hand.push(...extras);n.discardRow=n.discardRow.slice(0,left);
 n.melds.push({id:`meld-${n.melds.length+1}`,ownerId:np.id,cards:sortCards([...hand,...used]),laidOffBy:{},kind:meldCards.every(c=>c.rank===meldCards[0].rank)?"set":"run"});n.currentTurnMeldIds=[...(n.currentTurnMeldIds??[]),n.melds[n.melds.length-1].id];
 if(collected.some(c=>c.id===n.crownCardId)){np.status.crowned=true;n.crownCardId=undefined;}
 const collectedIds=new Set(collected.map(c=>c.id));
 for(const marker of n.assistDiscards??[])if(collected.some(c=>c.id===marker.cardId)&&used.some(c=>c.id===marker.cardId)){
   if(marker.playerId!==np.id&&marker.kind==="crown"&&used.some(c=>c.id===s.crownCardId)){const assister=n.players.find(x=>x.id===marker.playerId)!;addPenalty(assister,"crownAssist");assister.status.crownAssistWarning=false;}
   if(marker.playerId!==np.id&&marker.kind==="greedy"&&used.some(isGreedyCard))addPenalty(n.players.find(x=>x.id===marker.playerId)!,"greedyAssist");
 }
 n.assistDiscards=(n.assistDiscards??[]).filter(marker=>!collectedIds.has(marker.cardId));
 if(n.previousTurnAssist?.nextPlayerId===np.id&&(n.previousTurnAssist.discardCardId&&used.some(c=>c.id===n.previousTurnAssist!.discardCardId)))n.assistUsedThisTurn=true;
 np.status.darkness=false;np.status.crownAssistWarning=false;np.status.greedyAssistWarning=false;n.phase="phase2";n.message=`${np.name} picked up the discard row and made a meld.`;return n;
}
export function meldFromHand(s:GameState,ids:string[],allowDarkness=false):GameState {
 requirePhase(s,"phase2");const p=current(s);if(p.status.darkness&&!allowDarkness)throw new Error("Darkness prevents melding.");
 const cards=getCards(p.hand,ids);if(!isValidMeld(cards))throw new Error("A meld must be a valid set or run of at least three cards.");if(p.hand.length-cards.length<1)throw new Error("You cannot meld your entire hand. Keep at least one card.");
 const n=structuredClone(s),np=current(n);np.hand=remove(np.hand,ids);n.melds.push({id:`meld-${n.melds.length+1}`,ownerId:np.id,cards:sortCards(cards),laidOffBy:{},kind:cards.every(c=>c.rank===cards[0].rank)?"set":"run"});n.currentTurnMeldIds=[...(n.currentTurnMeldIds??[]),n.melds[n.melds.length-1].id];n.message=`${np.name} melded a ${n.melds[n.melds.length-1].kind}.`;return n;
}
export function layOff(s:GameState,meldId:string,ids:string[],allowDarkness=false):GameState {
 requirePhase(s,"phase2");const p=current(s);if(p.status.darkness&&!allowDarkness)throw new Error("Darkness prevents laying off.");
 const cards=getCards(p.hand,ids),meld=s.melds.find(m=>m.id===meldId);if(!meld)throw new Error("That meld no longer exists.");if(!canAddToMeld(meld,cards))throw new Error("Those cards cannot extend that meld.");if(p.hand.length-cards.length<1)throw new Error("You cannot lay off your entire hand. Keep at least one card.");
 const n=structuredClone(s),np=current(n),nm=n.melds.find(m=>m.id===meldId)!;np.hand=remove(np.hand,ids);nm.cards=sortCards([...nm.cards,...cards]);for(const c of cards){nm.laidOffBy[c.id]=np.id;if(isGreedyCard(c)&&nm.ownerId!==np.id)addPenalty(n.players.find(x=>x.id===nm.ownerId)!,"greedyLayOffAssist");}
 if(n.previousTurnAssist?.nextPlayerId===np.id&&n.previousTurnAssist.meldIds.includes(meldId))n.assistUsedThisTurn=true;
 n.message=`${np.name} laid off ${cards.length} card${cards.length===1?"":"s"}.`;return n;
}
export function canLayOffCard(card:Card,melds:Meld[]):boolean{return melds.some(m=>canAddToMeld(m,[card]));}
function canFormWithPair(card:Card,other:Card):boolean {
 if(card.id===other.id)return false;
 if(card.rank===other.rank&&card.suit!==other.suit)return true;
 if(card.suit!==other.suit)return false;
 return Math.abs(rankValue[card.rank]-rankValue[other.rank])<=2;
}
function canFormWithMissingGreedyPair(card:Card,row:Card[]):boolean {
 const deck=createDeck();
 return row.some(other=>
  deck.some(third=>
   third.id!==card.id&&third.id!==other.id&&
   (isGreedyCard(card)||isGreedyCard(other)||isGreedyCard(third))&&
   isValidMeld([card,other,third])
  )
 );
}
function isFullDiscard(card:Card,row:Card[]):boolean{return row.some((a,i)=>row.slice(i+1).some(b=>isValidMeld([card,a,b])));}
function isFlushKnock(s:GameState,playerId:string):boolean {
 const cards=s.melds.flatMap(m=>m.cards.filter(c=>m.laidOffBy[c.id]===playerId||(!m.laidOffBy[c.id]&&m.ownerId===playerId)));
 return cards.length>0&&cards.every(c=>c.suit===cards[0].suit);
}
export function discardFromHand(s:GameState,cardId:string,darkKnock=false):GameState {
 requirePhase(s,"phase2");const p=current(s),card=p.hand.find(c=>c.id===cardId);if(!card)throw new Error("That card is not in your hand.");
 const n=structuredClone(s),np=current(n),couldLay=canLayOffCard(card,n.melds),greedy=isGreedyCard(card),full=isFullDiscard(card,n.discardRow),crown=n.crownCardId?n.discardRow.find(c=>c.id===n.crownCardId):undefined;
 if(couldLay)addPenalty(np,"layOffDiscard");if(full)addPenalty(np,"fullDiscard");
 if(crown&&canFormWithPair(card,crown))np.status.crownAssistWarning=true;
 const greedyAssistPossible=canFormWithMissingGreedyPair(card,n.discardRow);
 if(greedyAssistPossible)np.status.greedyAssistWarning=true;
 const pending:AssistDiscard[]=[...(n.assistDiscards??[])];
 if(crown&&canFormWithPair(card,crown))pending.push({cardId,playerId:np.id,kind:"crown"});
 if(greedyAssistPossible)pending.push({cardId,playerId:np.id,kind:"greedy"});
 np.hand=remove(np.hand,[cardId]);n.discardRow.push(card);n.assistDiscards=pending;
 if(np.hand.length===0){
   if(couldLay)np.status.layOffEnd=true;if(greedy)np.status.greedyEnd=true;np.status.knock=true;
   if(darkKnock)np.status.darkKnock=true;
   const flush=isFlushKnock(n,np.id);
   if(flush&&darkKnock){np.status.darkFlushKnock=true;np.status.darkKnock=false;np.status.flushKnock=false;}
   else if(flush)np.status.flushKnock=true;
   if(n.assistUsedThisTurn&&n.previousTurnAssist?.playerId!==np.id)addPenalty(n.players.find(x=>x.id===n.previousTurnAssist!.playerId)!,"stupid");
   end(n,"knock");n.winnerId=np.id;n.message=`${np.name} knocked and ended the game.`;return n;
 }
 const previous={playerId:np.id,nextPlayerId:n.players[(n.turnIndex+1)%n.players.length].id,meldIds:[...(n.currentTurnMeldIds??[])],discardCardId:cardId};
 n.previousTurnAssist=previous;n.assistUsedThisTurn=false;n.currentTurnMeldIds=[];
 n.turnIndex=(n.turnIndex+1)%n.players.length;
 if(n.deck.length===0){end(n,"deck-empty");return n;}
 const next=current(n);next.status.crownAssistWarning=false;next.status.greedyAssistWarning=false;
 n.phase="phase1";n.message=`It is now ${next.name}'s turn.`;return n;
}
export function resolveDarkKnock(s:GameState,actions:({type:"meld";cardIds:string[]}|{type:"layoff";meldId:string;cardIds:string[]})[],discardCardId:string):GameState {
 if(s.phase!=="phase2"||!current(s).status.darkness)throw new Error("Dark Knock is only available during Phase 2 while you have Darkness.");
 let n=structuredClone(s);
 for(const a of actions)n=a.type==="meld"?meldFromHand(n,a.cardIds,true):layOff(n,a.meldId,a.cardIds,true);
 if(current(n).hand.length!==1||current(n).hand[0].id!==discardCardId)throw new Error("Dark Mode only becomes real if your final discard Knocks.");
 // A successful Dark Knock consumes Darkness; its own multiplier replaces the ordinary Darkness multiplier.
 current(n).status.darkness=false;
 return discardFromHand(n,discardCardId,true);
}
export function calculateScores(s:GameState):Record<string,number>{
 const result:Record<string,number>={};
 for(const p of s.players){
  let score=-p.hand.reduce((a,c)=>a+cardScore(c),0);
  for(const m of s.melds)for(const c of m.cards){const contributor=m.laidOffBy[c.id];if(contributor===p.id)score+=cardScore(c);else if(!contributor&&m.ownerId===p.id)score+=cardScore(c);}
  const st=p.status;
  score+=(st.crowned?50:0)+(st.layOffEnd?50:0)+(st.greedyEnd?50:0)+(st.knock?50:0);
  score-=50*(penaltyCount(p,"greedyLayOffAssist")+penaltyCount(p,"layOffDiscard")+penaltyCount(p,"fullDiscard")+penaltyCount(p,"stupid")+penaltyCount(p,"crownAssist")+penaltyCount(p,"greedyAssist"));
  if(st.darkFlushKnock)score*=4;else{if(st.darkKnock)score*=2;if(st.flushKnock)score*=2;}
  result[p.id]=score*(st.darkness?2:1);
 }
 return result;
}
export function getPlayerHandSize(s:GameState,id:string):number{return s.players.find(p=>p.id===id)?.hand.length??0;}
export function cardRankValue(rank:Rank):number{return rankValue[rank];}
export function isSuit(v:string):v is Suit{return SUITS.includes(v as Suit);}
export function isRank(v:string):v is Rank{return RANKS.includes(v as Rank);}