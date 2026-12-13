export function questionCounts(bank){
 const categories=['Everything',...new Set(bank.map(q=>q[0]))];
 return Object.fromEntries(categories.map(category=>[category,Object.fromEntries(['Classic','Mixed','Hard'].map(difficulty=>[difficulty,bank.filter(q=>(category==='Everything'||q[0]===category)&&(difficulty==='Mixed'||(q[7]||'Classic')===difficulty)).length]))]));
}
