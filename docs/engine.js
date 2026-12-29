const teams = ['Horizon Warriors','Horizon Smashers','SH Blasters','SunRisers Horizon']
const levels = {Beginner:25,Intermediate:50,Advanced:75,Expert:100}
function points([,position,role,bat,bowl,type,keeper]){
  const n = (position==='Middle Order'?75:100)+(role==='All Rounder'?150:100)
    +(levels[bat]||0)+(levels[bowl]||0)+({Fast:75,Medium:50,Spin:75}[type]||0)+(keeper==='Yes'?50:0)
  // Python round() ties go to the even hundred.
  return n%200===50?n-50:Math.round(n/100)*100
}
function check(ok,msg='Invalid auction data'){
  if(!ok) throw Error(msg)
}
function fresh(names,budget,players){
  check(Array.isArray(names)&&names.length>=2&&names.length<=16&&new Set(names).size===names.length,'Use 2 to 16 distinct teams')
  check(Number.isSafeInteger(budget)&&budget>0&&budget<=10000000,'Check the purse')
  check(Array.isArray(players)&&players.length&&players.length<=300,'Use 1 to 300 players')
  for(const n of [...names,...players.map(p=>p.name)]) check(typeof n==='string'&&n.trim()&&n.length<=55,'Check names (55 characters max)')
  const pool=players.map(({name,role,base,position='',bat='',bowl='',type='',keeper=''})=>{
    check(Number.isInteger(base)&&base>0&&base<=budget,'Check base prices')
    for(const v of [role,position,bat,bowl,type,keeper]) check(typeof v==='string'&&v.length<=30)
    return {name,role,base,position,bat,bowl,type,keeper}
  })
  return {names,budget,pool,queue:pool.map((_,i)=>i),results:[],bids:[],version:0}
}
function balance(s,t){
  return s.results.reduce((v,r)=>r.team===t?v-r.price:v,s.budget)
}
function change(state,a){
  check(a.version===state.version,'Auction updated. Review before trying again.')
  let s=JSON.parse(JSON.stringify(state))
  const id=s.queue[0], last=s.bids[s.bids.length-1]
  switch(a.kind){
    case 'setup':
      s=fresh(a.names,a.budget,a.players)
      break
    case 'pick':
      check(!last&&s.queue.includes(a.id),'Clear bids first')
      s.queue=[a.id,...s.queue.filter(i=>i!==a.id)]
      break
    case 'bid':
      check(id!==undefined&&Number.isInteger(a.team)&&s.names[a.team]&&a.team!==last?.team,'Select a different team')
      check(Number.isInteger(a.price)&&a.price>=(last?last.price+50000:s.pool[id].base),'Bid below minimum')
      check(a.price<=balance(s,a.team),'Insufficient purse')
      check(s.bids.length<1000,'Bid limit reached')
      s.bids.push({price:a.price,team:a.team})
      break
    case 'back':
      check(last)
      s.bids.pop()
      break
    case 'sold':
    case 'unsold':
      check(id!==undefined&&!!last===(a.kind==='sold'))
      s.results.unshift({id,team:last?.team??null,price:last?.price??0})
      s.queue.shift()
      s.bids=[]
      break
    case 'undo':
      check(!last&&s.results.length,'Clear active bids first')
      s.queue.unshift(s.results.shift().id)
      break
    case 'recall':
      check(!last&&s.results.some(r=>r.team===null))
      s.queue.push(...s.results.filter(r=>r.team===null).reverse().map(r=>r.id))
      s.results=s.results.filter(r=>r.team!==null)
      break
    default: throw Error('Unknown action')
  }
  s.version=state.version+1
  return s
}
function sample(){
  const players='Aman Verma,Dev Patel,Arjun Rao,Sameer Gupta,Anil Joshi,Karan Shah,Rajat Das,Vijay Bose,Aditya Jain,Manish Roy,Ajay Nair,Rishi Sen,Rohan Sharma,Vikram Singh,Siddharth Rao,Akash Mehta,Nikhil Reddy,Pranav Kumar,Rahul Dutta,Raj Malhotra,Varun Sinha,Kunal Yadav,Ashwin Rao,Shiv Kapoor,Harsh Goyal,Deepak Rana,Suraj Dev,Ankit Paul,Amar Bhat,Aryan Sen,Kiran Rao,Neel Verma,Parth Shah,Ishan Kumar,Ravi Raj,Yash Gupta,Sam Thomas,Rajesh Gupta,Sunny Shah,Anuj Singh,Mohit Rao,Rohit Das,Jay Rao,Alok Soni,Kartik Roy,Arun Pillai,Prakash Nair,Rajiv Shah,Vishal Gupta,Abhay Das'.split(',').map((name,i)=>{
    const role=['All Rounder','Bowler','Batsman'][i%3],position=['Middle Order','Finisher','Opener'][i%3]
    const bat=i%3===1?'Intermediate':'Advanced',bowl=i%3===2?'NA':'Advanced',type=['Medium','Spin','None'][i%3]
    return {name,role,position,bat,bowl,type,base:500*points([name,position,role,bat,bowl,type])}
  })
  let s=fresh(teams,10000000,players)
  for(const [i,price] of [1200,1800,2300,0,1500,900,2200,1700,0,2400,1100,1600].entries()){
    if(price)s=change(s,{version:s.version,kind:'bid',price:price*500,team:i%4})
    s=change(s,{version:s.version,kind:price?'sold':'unsold'})
  }
  return s
}
export {change,teams,balance,sample,points,check}
