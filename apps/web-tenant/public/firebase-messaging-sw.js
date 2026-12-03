/* Notificaciones push del panel (Firebase Cloud Messaging).
 * Convive con el service worker de la PWA (sw.js): este usa su propio alcance
 * (/firebase-cloud-messaging-push-scope) y solo recibe avisos.
 * La configuración pública de Firebase llega en la URL de registro.
 * Con el panel cerrado o en segundo plano, el SDK muestra la notificación y
 * al tocarla abre el enlace que manda el servidor (fcmOptions.link). */
importScripts('https://www.gstatic.com/firebasejs/12.11.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.11.0/firebase-messaging-compat.js');

const p = new URL(self.location.href).searchParams;
firebase.initializeApp({
  apiKey: p.get('apiKey'),
  projectId: p.get('projectId'),
  messagingSenderId: p.get('messagingSenderId'),
  appId: p.get('appId'),
});
firebase.messaging();
