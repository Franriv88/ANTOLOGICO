import { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity, Linking, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import CustomAlert from '../components/CustomAlert';
import {
  TIPOS_ALUMNO, permisoActual, registrarDispositivo, escucharPreferencias, guardarPreferencias,
} from '../lib/notificaciones';
import { colors, spacing, radius } from '../lib/theme';

function Fila({ label, hint, value, onChange, disabled, ultimo }) {
  return (
    <View style={[s.fila, !ultimo && s.filaBorde]}>
      <View style={{ flex: 1, paddingRight: spacing.md }}>
        <Text style={s.filaLabel}>{label}</Text>
        {hint ? <Text style={s.filaHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: colors.surface200, true: colors.primary }}
        thumbColor={colors.white}
      />
    </View>
  );
}

export default function NotificacionesScreen() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [permiso, setPermiso] = useState(null);
  const [activando, setActivando] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });

  useFocusEffect(useCallback(() => { permisoActual().then(setPermiso); }, []));
  useEffect(() => (uid ? escucharPreferencias(uid, setPrefs) : undefined), [uid]);

  const valor = (k) => prefs?.[k] !== false;
  const todas = TIPOS_ALUMNO.every(t => valor(t.key));

  async function guardar(cambios) {
    const nuevas = { ...(prefs || {}), ...cambios };
    setPrefs(nuevas);
    try { await guardarPreferencias(uid, nuevas); }
    catch {
      setAlertConfig({ visible: true, title: 'Sin conexión', message: 'No se pudo guardar. Probá de nuevo.', buttons: [{ text: 'OK' }] });
    }
  }

  async function activar() {
    setActivando(true);
    try {
      const r = await registrarDispositivo(uid, { preguntar: true });
      setPermiso(r === 'granted' ? 'granted' : await permisoActual());
      if (r !== 'granted') {
        setAlertConfig({
          visible: true,
          title: 'Notificaciones desactivadas',
          message: 'Para recibir avisos, permití las notificaciones de Antológico en los ajustes del teléfono.',
          buttons: [{ text: 'Ahora no', style: 'cancel' }, { text: 'Abrir ajustes', onPress: () => Linking.openSettings() }],
        });
      }
    } catch {
      setAlertConfig({ visible: true, title: 'Error', message: 'No se pudieron activar las notificaciones. Probá de nuevo en unos minutos.', buttons: [{ text: 'OK' }] });
    }
    setActivando(false);
  }

  const cargando = !prefs;

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>
      <Text style={s.titulo}>Notificaciones</Text>
      <Text style={s.sub}>Elegí qué avisos querés recibir en este teléfono.</Text>

      {permiso && permiso !== 'granted' && (
        <View style={s.aviso}>
          <Text style={s.avisoTexto}>
            Las notificaciones están apagadas en este teléfono. Activalas para enterarte de talleres nuevos y cambios en tus reservas.
          </Text>
          <TouchableOpacity style={[s.btn, activando && { opacity: 0.5 }]} onPress={activar} disabled={activando}>
            {activando ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Activar notificaciones</Text>}
          </TouchableOpacity>
        </View>
      )}

      <View style={s.card}>
        <Fila label="Todas" value={todas} disabled={cargando}
          onChange={v => guardar(Object.fromEntries(TIPOS_ALUMNO.map(t => [t.key, v])))} />
        {TIPOS_ALUMNO.map((t, i) => (
          <Fila key={t.key} label={t.label} hint={t.hint} value={valor(t.key)} disabled={cargando}
            onChange={v => guardar({ [t.key]: v })} ultimo={i === TIPOS_ALUMNO.length - 1} />
        ))}
      </View>

      <View style={s.card}>
        <Fila label="Sonido" hint="Un aviso sonoro suave al llegar cada notificación." value={valor('sonido')}
          disabled={cargando} onChange={v => guardar({ sonido: v })} ultimo />
      </View>

      <Text style={s.nota}>
        Los talleres nuevos llegan de los espacios que seguís. Para dejar de recibirlos de un espacio, dejá de seguirlo.
      </Text>

      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig(c => ({ ...c, visible: false }))}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface0 },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  titulo: { fontSize: 22, fontWeight: '600', color: colors.ink, marginBottom: 4 },
  sub: { fontSize: 14, color: colors.inkMuted, marginBottom: spacing.lg },
  aviso: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primary + '55',
    borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.lg,
  },
  avisoTexto: { fontSize: 14, color: colors.ink, lineHeight: 20, marginBottom: spacing.md },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  card: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.surface200,
    borderRadius: radius.lg, paddingHorizontal: spacing.md, marginBottom: spacing.lg,
  },
  fila: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  filaBorde: { borderBottomWidth: 1, borderBottomColor: colors.surface200 },
  filaLabel: { fontSize: 15, fontWeight: '500', color: colors.ink },
  filaHint: { fontSize: 12, color: colors.inkMuted, marginTop: 2, lineHeight: 17 },
  nota: { fontSize: 12, color: colors.inkLight, lineHeight: 18 },
});
