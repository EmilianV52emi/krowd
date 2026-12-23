import * as Linking from 'expo-linking';

/** Only web links open: the database already refuses anything else, this guards old or odd rows. */
export function isTicketUrl(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\/\S+$/i.test(url.trim());
}

/** Opens the organizer's ticket shop in the browser (a new tab on the web). */
export function openTicketUrl(url: string | null | undefined) {
  if (!isTicketUrl(url)) return;
  Linking.openURL(url.trim()).catch((e) => console.warn('[tickets] could not open', url, e));
}
