const APPS_CON_WEBVIEW = /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Line\/|; wv\)/;

/** El SDK de emisión de IVS no soporta webviews (el navegador interno de otras apps). */
export function esWebview(userAgent: string): boolean {
  // En iOS una webview no se anuncia como Safari.
  return APPS_CON_WEBVIEW.test(userAgent) || (/iPhone|iPad|iPod/.test(userAgent) && !userAgent.includes('Safari/'));
}
