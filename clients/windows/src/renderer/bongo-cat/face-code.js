// MY1 is a stable wire format. Array positions and palette indices are part
// of the version: append new choices only, give incompatible layouts a new tag.
const FaceCode = (() => {
  const breeds = ['golden','bobtail','ragdoll','british','luna','maine']
  const fields = {
    breed: 5, fur: 10, shade: 6, bib: 10, ears: 5, iris: 8, other: 8,
    nose: 5, cheeks: 4, height: 4, spread: 4, size: 4, mark: 7,
    paint: 10, mirror: 1, paw: 10, strength: 3, chin: 4
  }
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  const specs = Object.entries(fields).map(([key,max])=>({key,max,bits:Math.ceil(Math.log2(max+1))}))
  function initial(breed = 0) {
    return { ...Object.fromEntries(specs.map(f=>[f.key,0])), breed,
      shade:3, cheeks:2, height:2, spread:2, size:2, strength:2, chin:2 }
  }
  // Two error-detecting symbols for transcription mistakes.
  function check(s) {
    let value=137
    for(const c of s)value=(value*33+alphabet.indexOf(c)+1)%1021
    return alphabet[value>>5]+alphabet[value&31]
  }
  function encode(face) {
    let bits=''
    for(const {key,max,bits:n} of specs){
      const v=face[key]
      if(!Number.isInteger(v)||v<0||v>max)throw Error('[[pet.settingsOutRange]]')
      bits+=v.toString(2).padStart(n,'0')
    }
    // MY2 adds a 7 by 5 coat map, two bits per cell, row by row.
    if(face.zones){
      if(!/^[0-3]{35}$/.test(face.zones))throw Error('[[pet.settingsOutRange]]')
      for(const c of face.zones)bits+=Number(c).toString(2).padStart(2,'0')
    }
    let text=''
    for(let i=0;i<bits.length;i+=5)text+=alphabet[parseInt(bits.slice(i,i+5).padEnd(5,'0'),2)]
    return (face.zones?'MY2-':'MY1-')+(text+check(text)).match(/.{1,5}/g).join('-')
  }
  function decode(code) {
    if(typeof code!=='string'||code.length>100)throw Error('[[pet.pasteCatCode]]')
    const s=code.toUpperCase().replace(/[\s-]/g,'')
    if(!/^MY[12]/.test(s))throw Error('[[pet.useMy1OrMy2Code]]')
    const raw=s.slice(3).replace(/O/g,'0').replace(/[IL]/g,'1')
    const body=raw.slice(0,-2)
    if(check(body)!==raw.slice(-2))throw Error('[[pet.invalidOrIncompleteCodeCopyAgain]]')
    const bits=[...body].map(c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('')
    let pos=0
    const face={}
    for(const f of specs)face[f.key]=parseInt(bits.slice(pos,pos+=f.bits),2)
    if(s.startsWith('MY2')){
      face.zones=''
      for(let i=0;i<35;i++)face.zones+=parseInt(bits.slice(pos,pos+=2),2)
    }
    if(encode(face).slice(4).replace(/-/g,'')!==raw)throw Error('[[pet.invalidCodeFormat]]')
    return face
  }
  return { breeds,initial,encode,decode }
})()
if(typeof module!=='undefined' && module.exports) module.exports=FaceCode
