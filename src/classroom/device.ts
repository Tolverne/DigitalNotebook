import { getOrCreateSetting } from '../core/db'
import { base64url, challengeText, publicPart, type PublicKey } from './protocol'
type DeviceKey={privateKey:CryptoKey;publicKey:PublicKey}
export const deviceKey=(origin:string)=>getOrCreateSetting<DeviceKey>('classroom-device-key-v1:'+origin,async()=>{
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  return {privateKey:keys.privateKey,publicKey:publicPart(await crypto.subtle.exportKey('jwk',keys.publicKey))}
})
export async function proof(nonce:string,origin:string){
  const key=await deviceKey(origin)
  return {type:'authenticate',publicKey:key.publicKey,signature:base64url(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,challengeText(nonce)))}
}
