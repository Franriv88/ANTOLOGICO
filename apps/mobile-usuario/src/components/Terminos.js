import { useEffect, useState } from 'react';
import { Modal, View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polyline } from 'react-native-svg';
import { signOut } from 'firebase/auth';
import { colors, spacing, radius } from '../lib/theme';
import { getAuth } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { obtenerTerminos, versionAceptada, aceptarTerminos } from '../services/terminos';
import { olvidarDispositivo } from '../lib/notificaciones';

// ── HTML simple (el que genera el editor del Super Admin) → componentes nativos ──

const ENTIDADES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decodificar = t => t.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, m => ENTIDADES[m]);

function partesInline(html) {
  const partes = [];
  const estilo = { b: 0, i: 0, u: 0 };
  html.replace(/<br\s*\/?>/gi, '\n').split(/(<\/?(?:strong|b|em|i|u)>)/i).forEach(tok => {
    const m = /^<(\/?)(strong|b|em|i|u)>$/i.exec(tok);
    if (m) {
      const k = { strong: 'b', b: 'b', em: 'i', i: 'i', u: 'u' }[m[2].toLowerCase()];
      estilo[k] += m[1] ? -1 : 1;
      return;
    }
    const texto = decodificar(tok.replace(/<[^>]+>/g, ''));
    if (texto) partes.push({ texto, b: estilo.b > 0, i: estilo.i > 0, u: estilo.u > 0 });
  });
  return partes;
}

function bloques(html) {
  const numerado = html.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    let n = 0;
    return inner.replace(/<li[^>]*>/gi, () => `<li data-n="${++n}">`);
  });
  const lista = [];
  const re = /<(h2|h3|p|li|blockquote)([^>]*)>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;
  let m;
  while ((m = re.exec(numerado))) {
    if (!m[1]) { lista.push({ tipo: 'hr' }); continue; }
    const tipo = m[1].toLowerCase();
    const n = /data-n="(\d+)"/.exec(m[2])?.[1];
    lista.push({ tipo, n, partes: partesInline(m[3].replace(/<\/?p[^>]*>/gi, '')) });
  }
  return lista;
}

function TerminosTexto({ html }) {
  return bloques(html).map((bl, i) => {
    if (bl.tipo === 'hr') return <View key={i} style={s.hr} />;
    const contenido = bl.partes.map((p, j) => (
      <Text key={j} style={[p.b && s.bold, p.i && s.italic, p.u && s.underline]}>{p.texto}</Text>
    ));
    if (bl.tipo === 'li') {
      return (
        <View key={i} style={s.li}>
          <Text style={s.p}>{bl.n ? `${bl.n}.` : '•'}</Text>
          <Text style={[s.p, { flex: 1 }]}>{contenido}</Text>
        </View>
      );
    }
    const estilo = bl.tipo === 'h2' ? s.h2 : bl.tipo === 'h3' ? s.h3 : bl.tipo === 'blockquote' ? [s.p, s.quote] : s.p;
    return <Text key={i} style={estilo}>{contenido}</Text>;
  });
}

function Casilla({ checked, onPress, color = colors.primary, children, light }) {
  return (
    <TouchableOpacity style={s.casillaRow} onPress={onPress} activeOpacity={0.7}>
      <View style={[s.casilla, { borderColor: light ? '#fff' : color }, checked && { backgroundColor: light ? '#fff' : color }]}>
        {checked && (
          <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={light ? color : '#fff'} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
            <Polyline points="20 6 9 17 4 12" />
          </Svg>
        )}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </TouchableOpacity>
  );
}

export function TerminosModal({ html, visible, onClose }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={s.header}>
          <Text style={s.titulo}>Términos y condiciones</Text>
          <TouchableOpacity onPress={onClose}><Text style={s.cerrar}>Cerrar</Text></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body}><TerminosTexto html={html} /></ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// Casilla del formulario de registro (texto blanco sobre el fondo coral del login).
export function TerminosCheckbox({ vigente, checked, onChange }) {
  const [ver, setVer] = useState(false);
  if (!vigente) return null;
  return (
    <View style={{ marginTop: spacing.lg }}>
      <Casilla checked={checked} onPress={() => onChange(!checked)} light>
        <Text style={s.checkTextLight}>
          Leí y acepto los{' '}
          <Text style={s.linkLight} onPress={() => setVer(true)}>términos y condiciones</Text>
          {' '}de Antológico.
        </Text>
      </Casilla>
      <TerminosModal html={vigente.html} visible={ver} onClose={() => setVer(false)} />
    </View>
  );
}

// Bloquea la app hasta que el usuario acepte la versión vigente.
export function TerminosGate() {
  const { user } = useAuth();
  const [estado, setEstado] = useState(null); // { vigente, aceptada }
  const [acepto, setAcepto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  useEffect(() => {
    setEstado(null);
    setAcepto(false);
    if (!user?.uid) return;
    let alive = true;
    (async () => {
      const vigente = await obtenerTerminos();
      if (!vigente) return;
      const aceptada = await versionAceptada(user.uid);
      if (alive) setEstado({ vigente, aceptada });
    })();
    return () => { alive = false; };
  }, [user?.uid]);

  if (!estado || estado.aceptada >= estado.vigente.version) return null;

  async function aceptar() {
    setSaving(true); setError('');
    try {
      await aceptarTerminos(estado.vigente.version);
      setEstado(e => ({ ...e, aceptada: e.vigente.version }));
    } catch (err) {
      if (err?.code === 'functions/failed-precondition') {
        const vigente = await obtenerTerminos();
        if (vigente) setEstado(e => ({ ...e, vigente }));
        setAcepto(false);
        setError('Los términos se acaban de actualizar. Leé la nueva versión y volvé a aceptarla.');
      } else {
        setError('No pudimos registrar tu aceptación. Intentá de nuevo.');
      }
    } finally {
      setSaving(false);
    }
  }

  const actualizacion = estado.aceptada > 0;
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}}>
      <SafeAreaView style={s.screen}>
        <View style={s.headerCol}>
          <Text style={s.titulo}>{actualizacion ? 'Actualizamos los términos y condiciones' : 'Términos y condiciones'}</Text>
          <Text style={s.sub}>
            {actualizacion
              ? 'Para seguir usando Antológico, leé y aceptá la nueva versión.'
              : 'Para terminar tu registro, leé y aceptá los términos y condiciones.'}
          </Text>
        </View>
        <ScrollView contentContainerStyle={s.body}><TerminosTexto html={estado.vigente.html} /></ScrollView>
        <View style={s.footer}>
          <Casilla checked={acepto} onPress={() => setAcepto(!acepto)}>
            <Text style={s.checkText}>Leí y acepto los términos y condiciones.</Text>
          </Casilla>
          {error ? <Text style={s.error}>{error}</Text> : null}
          <TouchableOpacity style={[s.btn, (!acepto || saving) && { opacity: 0.45 }]} onPress={aceptar} disabled={!acepto || saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Aceptar y continuar</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={async () => { await olvidarDispositivo(getAuth().currentUser?.uid).catch(() => {}); signOut(getAuth()); }} disabled={saving} style={s.logout}>
            <Text style={s.logoutText}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerCol: { padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
  titulo: { fontSize: 18, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  sub: { fontSize: 13, color: colors.inkMuted, marginTop: 4, lineHeight: 18 },
  cerrar: { fontSize: 15, fontWeight: '600', color: colors.primary },
  body: { padding: spacing.base, paddingBottom: spacing.xl },
  h2: { fontSize: 17, fontWeight: '700', color: colors.ink, marginTop: 14, marginBottom: 6 },
  h3: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 12, marginBottom: 4 },
  p: { fontSize: 14, color: colors.ink, lineHeight: 21, marginVertical: 3 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.border, paddingLeft: 10, color: colors.inkMuted },
  li: { flexDirection: 'row', gap: 8, paddingLeft: 6 },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: 12 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
  footer: { padding: spacing.base, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.md },
  casillaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  casilla: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  checkTextLight: { fontSize: 13, color: 'rgba(255,255,255,0.9)', lineHeight: 19 },
  linkLight: { color: '#fff', fontWeight: '700', textDecorationLine: 'underline' },
  error: { fontSize: 13, color: colors.red },
  btn: { backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 15, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  logout: { alignItems: 'center', paddingVertical: 6 },
  logoutText: { color: colors.inkMuted, fontSize: 14, fontWeight: '500' },
});
