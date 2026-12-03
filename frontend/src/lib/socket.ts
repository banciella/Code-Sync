import { io, Socket } from 'socket.io-client';
import { getToken } from './api';

export const createSocket = (): Socket =>
  io({ auth: { token: getToken() }, transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 3000 });
