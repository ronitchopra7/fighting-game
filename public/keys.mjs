export const actions = {
  forward:["Move forward","KeyW"], back:["Move back","KeyS"], left:["Move left","KeyA"], right:["Move right","KeyD"],
  attack:["Strike","Mouse0"], guard:["Guard","KeyF"], dash:["Dash","KeyQ"], jump:["Jump","Space"],
  first:["First ability","Digit1"], second:["Second ability","Digit2"], camera:["Switch camera","KeyV"],
  third:["Third ability","Digit3"], fourth:["Fourth ability","Digit4"], ultimate:["Ultimate","KeyG"],
  slide:["Momentum slide","KeyC"], score:["Scoreboard","Tab"],
};
export const defaults = () => Object.fromEntries(Object.entries(actions).map(([name,[,key]])=>[name,key]));
export const bindable = code => typeof code==="string" && code!=="Escape" &&
  /^(Key[A-Z]|Digit[0-9]|Numpad[A-Z0-9]+|Arrow(Up|Down|Left|Right)|Mouse[0-4]|Space|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|Enter|CapsLock)$/.test(code);
export function keyLabel(code) {
  const special={Mouse0:"M1",Mouse1:"M3",Mouse2:"M2",Mouse3:"M4",Mouse4:"M5",
    ArrowUp:"↑",ArrowDown:"↓",ArrowLeft:"←",ArrowRight:"→",Backquote:"\u0060",Minus:"−",Equal:"=",
    BracketLeft:"[",BracketRight:"]",Semicolon:";",Quote:"'",Comma:",",Period:".",Slash:"/",Backslash:"\\"};
  return special[code] || code.replace(/^(Key|Digit)/,"").replace(/^Numpad/,"Num ");
}
export function rebind(keys, action, code) {
  if (!bindable(code) || !Object.hasOwn(actions,action) || keys[action]===code) return keys;
  const other=Object.keys(actions).find(name=>keys[name]===code);
  return { ...keys, ...(other ? {[other]:keys[action]} : {}), [action]:code };
}
