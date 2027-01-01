import { EventEmitter } from 'node:events'

export const events = new EventEmitter()

export function broadcastToUser(userId: string, message: { type: string; [key: string]: unknown }) {
  events.emit('user', userId, message)
}
