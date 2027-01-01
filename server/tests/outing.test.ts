import {afterAll, beforeAll, beforeEach, expect, test} from 'vitest'
import type {FastifyInstance} from 'fastify'
import {buildApp, cleanUserData, createTestUser, db} from './helpers'
import {exportBackup, restoreBackup} from '../../shared/src/services/data-management'

let app:FastifyInstance
beforeAll(async () => {app = await buildApp({serveWeb:false})})
beforeEach(cleanUserData)
afterAll(async () => {await app.close()})

function setup() {
  const {device_id,id:user_id} = createTestUser()
  const start = Math.floor(Date.now()/60000)*60 - 86400
  db.prepare('UPDATE devices SET last_seen=0 WHERE id=?').run(device_id)
  const beat = async (seconds:number,active=true,app_name='Notes') => {
    const timestamp = start+seconds
    const response=await app.inject({method:'POST',url:'/api/heartbeat',payload:{
      device_id,device_name:'Test',device_type:'macos',timestamp,app_name,
      sample_id:seconds.toString(16).padStart(32,'0'),segment_id:'a',
      interaction_minutes: active ? [Math.floor(timestamp/60)*60] : [],
      input_events:{keyboard:active?1:0,mouse:0}
    }})
    expect(response.statusCode).toBe(200)
  }
  const read = (shown?:string,device=device_id)=>app.inject({method:'POST',url:'/api/outing/pending',
    payload:{device_id:device,user_id,shown}})
  const inventory = () => db.prepare('SELECT item_id,quantity FROM user_items WHERE user_id=?').all(user_id)
  const remaining = () => (db.prepare('SELECT remaining FROM outing_progress WHERE user_id=?').get(user_id) as {remaining:number})?.remaining
  return {user_id,beat,read,inventory,remaining}
}
test('only distinct active minutes advance the random target, returning the committed item',async()=>{
  const {beat,read,inventory,remaining,user_id}=setup()
  await beat(1,false)
  expect(remaining()).toBeUndefined()
  db.prepare('INSERT INTO outing_progress VALUES (?,2)').run(user_id)
  await beat(2)
  await beat(2)
  await beat(5,true,'Mail')
  await beat(62,false)
  expect(remaining()).toBe(1)
  expect(inventory()).toHaveLength(0)
  await beat(63)
  const {gift}=(await read()).json()
  expect(gift).toEqual({id:expect.any(String),item_id:expect.any(String),name:expect.any(String),category:expect.any(String)})
  expect(inventory()).toEqual([{item_id:gift.item_id,quantity:1}])
  expect(remaining()).toBeGreaterThanOrEqual(45)
  expect(remaining()).toBeLessThanOrEqual(90)
  expect((await read(gift.id,'wrong')).statusCode).toBe(403)
  expect((await read()).json().gift).toEqual(gift)
  const list=await app.inject({method:'GET',url:'/api/items/inventory?user_id='+user_id})
  expect(list.json()[0]).toMatchObject({item_id:gift.item_id,latest_outing:1,quantity:1})
  const backup=exportBackup()
  expect((await read(gift.id)).json().gift).toBeNull()
  expect((await read(gift.id)).json().gift).toBeNull()
  expect(restoreBackup(backup)).toBe(true)
  expect((await read()).json().gift).toEqual(gift)
  expect(inventory()).toEqual([{item_id:gift.item_id,quantity:1}])
})
test('offline minutes queue gifts in order, duplicates stack and replay does not regrant',async()=>{
  const {beat,read,inventory,user_id}=setup()
  db.prepare("DELETE FROM item_catalog WHERE id!='hat-crown'").run()
  for(const time of [1,61,121]) await beat(time)
  const first=(await read()).json().gift
  expect(first.item_id).toBe('hat-crown')
  db.prepare('UPDATE outing_progress SET remaining=1 WHERE user_id=?').run(user_id)
  await beat(181)
  await beat(181)
  expect(inventory()).toEqual([{item_id:first.item_id,quantity:2}])
  const next=(await read(first.id)).json().gift
  expect(next.id).not.toBe(first.id)
  expect(next.item_id).toBe(first.item_id)
  expect((await read(first.id)).json().gift).toEqual(next)
})
