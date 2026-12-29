// "Send location": share sheet, messaging deep links, map links, calendar invite.
import { nativeShareSheet, nativeCopy, nativeCalendar, openPage, server } from './native.js';

/**
 * Links that open a place in maps apps (on a phone, a link to one opens the
 * app itself when it's there). With `googleId` (the place's ID on Google),
 * Google Maps opens the place's own listing rather than a pin at its position.
 */
export function mapLinks(place) {
  const ll = `${place.lat},${place.lon}`;
  const q = encodeURIComponent(place.name ? `${place.name} ${place.address || ''}`.trim() : ll);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${ll}${place.googleId ? `&query_place_id=${encodeURIComponent(place.googleId)}` : ''}`,
    googleDirections: `https://www.google.com/maps/dir/?api=1&destination=${ll}`,
    apple: `https://maps.apple.com/?ll=${ll}&q=${q}`,
    waze: `https://waze.com/ul?ll=${ll}&navigate=yes`,
    osm: `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=18/${place.lat}/${place.lon}`,
    geo: `geo:${ll}?q=${ll}(${encodeURIComponent(place.name || 'Meeting spot')})`,
  };
}

export function shareText(place, { when, note } = {}) {
  const lines = [`Let's meet at ${place.name || 'this spot'}`];
  if (place.address) lines.push(place.address);
  if (when) lines.push(`${when.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`);
  if (note) lines.push(note);
  lines.push(mapLinks(place).google);
  lines.push('Sent with Meet');
  return lines.join('\n');
}

export function messagingLinks(text, subject = 'Meet up?') {
  const t = encodeURIComponent(text);
  return {
    whatsapp: `https://wa.me/?text=${t}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${t}`,
    sms: `sms:?&body=${t}`,
    email: `mailto:?subject=${encodeURIComponent(subject)}&body=${t}`,
  };
}

export async function nativeShare(place, text) {
  const shared = await nativeShareSheet(place.name || 'Meeting spot', text); // (the phone app's own)
  if (shared !== null) return shared;
  if (!navigator.share) return false;
  try {
    await navigator.share({ title: place.name || 'Meeting spot', text });
    return true;
  } catch (err) {
    return err?.name === 'AbortError'; // user closed the sheet: treat as handled
  }
}

export async function copyText(text) {
  const copied = await nativeCopy(text); // (the phone app's own)
  if (copied !== null) return copied;
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

const icsDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsEscape = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`);

const eventEnd = (start, minutes) => new Date(start.getTime() + minutes * 60000);
const eventTitle = (place) => `Meet up at ${place.name || 'the meeting spot'}`;
const eventPlace = (place) => place.address || `${place.lat},${place.lon}`;

/** Build an .ics calendar invite for the chosen place. */
export function calendarInvite(place, start, minutes = 120) {
  const end = eventEnd(start, minutes);
  const body = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meet//Meetup//EN', 'BEGIN:VEVENT',
    `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@meet`,
    `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(eventTitle(place))}`,
    `LOCATION:${icsEscape(eventPlace(place))}`,
    `GEO:${place.lat};${place.lon}`,
    `DESCRIPTION:${icsEscape(mapLinks(place).google)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return body.join('\r\n');
}

/**
 * In the phone app, which can't save files. On Android its calendar opens with the event filled in; an iPhone
 * opens the same invite from the Meet server, and offers to add it.
 */
export async function appCalendar(place, start, minutes = 120) {
  const event = { title: eventTitle(place), location: eventPlace(place), notes: mapLinks(place).google, start: start.getTime(), end: eventEnd(start, minutes).getTime() };
  if (await nativeCalendar(event) === null) openPage(calendarLink(place, start, minutes));
}

/** The invite from the Meet server. */
export function calendarLink(place, start, minutes = 120) {
  const q = new URLSearchParams({ name: place.name || '', address: place.address || '', lat: place.lat, lon: place.lon, start: start.toISOString(), minutes });
  if (place.googleId) q.set('gid', place.googleId);
  return server(`/api/calendar?${q}`);
}

export function download(filename, content, type = 'text/calendar') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
