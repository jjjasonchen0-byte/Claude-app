// The phone's own screens for this version: the iPhone's (Chat.tsx, Home.tsx) or, with --props
// '{"android":true}', a Pixel's (ChatAndroid.tsx, HomeAndroid.tsx). Both export the same things.
import React from 'react';
import { ANDROID, DARK } from '../theme';
import * as iosChat from './Chat';
import * as droidChat from './ChatAndroid';
import * as iosHome from './Home';
import * as droidHome from './HomeAndroid';

export type { Msg } from './Chat';
const chat = ANDROID ? droidChat : iosChat;
const home = ANDROID ? droidHome : iosHome;

export const CH = chat.CH;
export const ChatScreen = chat.ChatScreen;
export const StatusBar = chat.StatusBar;
export const keyPoint = chat.keyPoint;
export const KB_H = chat.KB_H;
export const FIELD_AT = chat.FIELD_AT;
export const SEND_UP = chat.SEND_UP;
/** "But where?": its bubble's middle (app px). */
export const WHERE = ANDROID ? droidChat.WHERE : { x: 106, y: 366 };
/** The bar at the foot of the screen: the iPhone's home indicator, or Android's gesture handle. */
const HomeIndicator: React.FC<{ color?: string }> = ({ color }) => (
  <div style={{ position: 'absolute', bottom: 8, left: 195 - 67, width: 134, height: 5, borderRadius: 3, background: color ?? (DARK ? '#fff' : '#000'), zIndex: 20 }} />
);
export const FootBar: React.FC<{ color?: string }> = ANDROID ? droidChat.NavHandle : HomeIndicator;

export const AppIcon = home.AppIcon;
export const HomeScreen = home.HomeScreen;
export const MEET_SLOT = home.MEET_SLOT;
export const MESSAGES_DOCK = home.MESSAGES_DOCK;
export const dockBox = home.dockBox;
export const iconBox = home.iconBox;
export const iconRadius = home.iconRadius;
