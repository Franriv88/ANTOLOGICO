import { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Path, Rect } from 'react-native-svg';
import CustomAlert from '../components/CustomAlert';
import { colors, spacing, radius } from '../lib/theme';
import { useAuth } from '../context/AuthContext';
import { LogoAntologico } from '../components/LogoAntologico';
import * as api from '../services/api';
import { encuentros } from '../lib/talleres';
import { agruparReservas } from '../lib/agruparReservas';
import { espacioPermiteCalendario, agregarAlCelular, abrirGoogleCalendar } from '../lib/calendario';

const TIPO_LABEL = { WORKSHOP: 'Workshop', TALLER: 'Taller', CLASE: 'Clase', CURSO: 'Curso', EXPERIENCIA: 'Experiencia' };
const horaDe = (d) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const diaCorto = (d) => d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });

function StatusBadge({ estado, metodoPago }) {
  // Link de pago: queda pendiente hasta que el organizador aprueba el comprobante.
  if (estado === 'PENDIENTE' && metodoPago === 'LINK') {
    return (
      <View style={[styles.statusBadge, { backgroundColor: colors.amberBg }]}>
        <Text style={[styles.statusText, { color: colors.amber }]}>Pago en revisión</Text>
      </View>
    );
  }
  const map = {
    CONFIRMADA: { bg: colors.greenBg, color: colors.green,  label: 'Confirmada' },
    CANCELADA:  { bg: colors.redBg,   color: colors.red,    label: 'Cancelada'  },
    PENDIENTE:  { bg: colors.amberBg, color: colors.amber,  label: 'Pendiente'  },
  };
  const s = map[estado] || map.PENDIENTE;
  return (
    <View style={[styles.statusBadge, { backgroundColor: s.bg }]}>
      <Text style={[styles.statusText, { color: s.color }]}>{s.label}</Text>
    </View>
  );
}

export default function MisReservasScreen({ navigation }) {
  const { user } = useAuth();
  const [reservas, setReservas]     = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading]       = useState(true);
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });
  // Espacios cuyo plan incluye "Agregar al calendario".
  const [conCalendario, setConCalendario] = useState(() => new Set());
  function showAlert(title, message, buttons = [{ text: 'OK' }], vertical = false) {
    setAlertConfig({ visible: true, title, message, buttons, vertical });
  }

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    try {
      const data = await api.reservas.listMine();
      data.sort((a, b) => {
        const dateA = a.workshop?.fecha ? new Date(a.workshop.fecha) : new Date(0);
        const dateB = b.workshop?.fecha ? new Date(b.workshop.fecha) : new Date(0);
        return dateA - dateB;
      });
      // Una tarjeta por reserva: los cupos de una misma reserva (una fila por
      // participante) se muestran y se cancelan juntos.
      const grupos = agruparReservas(data, { uid: () => 'yo' }).map(g => ({
        ...g,
        workshop: g.primera.workshop,
        participante: g.primera.participante,
      }));
      grupos.sort((a, b) => {
        const dateA = a.workshop?.fecha ? new Date(a.workshop.fecha) : new Date(0);
        const dateB = b.workshop?.fecha ? new Date(b.workshop.fecha) : new Date(0);
        return dateA - dateB;
      });
      setReservas(grupos);
      const espacios = new Map();
      for (const r of data) if (r.workshop?.espacio?.id) espacios.set(r.workshop.espacio.id, r.workshop.espacio);
      const permitidos = new Set();
      await Promise.all([...espacios.values()].map(async (e) => {
        if (await espacioPermiteCalendario(e)) permitidos.add(e.id);
      }));
      setConCalendario(permitidos);
    } catch (err) {
      console.error('Error loading reservas:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function handleCancel(reserva) {
    showAlert(
      'Cancelar reserva',
      reserva.cuposActivos > 1
        ? `¿Seguro que querés cancelar tu reserva en "${reserva.workshop?.nombre}"? Se liberan los ${reserva.cuposActivos} cupos (${reserva.activas.map(f => f.participante).filter(Boolean).join(', ')}).`
        : `¿Seguro que querés cancelar tu reserva en "${reserva.workshop?.nombre}"?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, cancelar',
          style: 'destructive',
          onPress: async () => {
            try {
              for (const f of reserva.activas) await api.reservas.cancel(f.id, f.workshop?.id);
            } catch (err) {
              showAlert('Error', err.message || 'No se pudo cancelar');
            } finally {
              load();
            }
          },
        },
      ],
    );
  }

  async function agregar(fn, reserva) {
    try {
      const aviso = await fn(reserva);
      if (aviso) showAlert('Calendario', aviso);
    } catch (err) {
      showAlert('Calendario', err.message || 'No se pudo agregar al calendario.');
    }
  }

  function handleCalendario(reserva) {
    showAlert(
      'Agregar al calendario',
      `Guardá los encuentros de "${reserva.workshop?.nombre}" para no olvidarte.`,
      [
        { text: 'Calendario del celular', onPress: () => agregar(agregarAlCelular, reserva) },
        { text: 'Google Calendar', onPress: () => agregar(abrirGoogleCalendar, reserva) },
        { text: 'Cerrar', style: 'cancel' },
      ],
      true,
    );
  }

  if (!user) {
    return (
      <View style={styles.authPrompt}>
        <LogoAntologico theme="light" width={100} />
        <Text style={styles.authTitle}>Mis Reservas</Text>
        <Text style={styles.authText}>Iniciá sesión para ver tus reservas.</Text>
        <TouchableOpacity
          style={styles.authBtn}
          onPress={() => navigation.navigate('Login')}
        >
          <Text style={styles.authBtnText}>Iniciar sesión</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function renderReserva({ item }) {
    const ws = item.workshop;
    const esp = ws?.espacio || {};
    const isActive = item.estado !== 'CANCELADA';
    const fechas = encuentros(ws);
    const futura = fechas.length > 0 && fechas[fechas.length - 1].getTime() > Date.now();
    const puedeCalendario = isActive && futura && conCalendario.has(esp.id);

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.espacioName}>
              {esp.nombre || 'Espacio'}{TIPO_LABEL[ws?.tipo] ? ` · ${TIPO_LABEL[ws.tipo]}` : ''}
            </Text>
            <Text style={styles.wsName} numberOfLines={1}>{ws?.nombre || '—'}</Text>
          </View>
          <StatusBadge estado={item.estado} metodoPago={item.metodoPago} />
        </View>

        {fechas.length === 1 && (
          <Text style={styles.wsDate}>{diaCorto(fechas[0])} · {horaDe(fechas[0])} hs</Text>
        )}
        {fechas.length > 1 && (
          <View style={{ marginBottom: 6 }}>
            <Text style={styles.wsDate}>{fechas.length} encuentros · {horaDe(fechas[0])} hs</Text>
            <View style={styles.dateChips}>
              {fechas.map((d) => (
                <View key={d.getTime()} style={[styles.dateChip, d.getTime() < Date.now() && styles.dateChipPast]}>
                  <Text style={styles.dateChipText}>{diaCorto(d)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {item.cupos > 1 ? (
          <View style={{ marginBottom: 4 }}>
            <View style={styles.metodoRow}>
              <Text style={styles.metodoLabel}>Cupos:</Text>
              <Text style={styles.metodoValue}>{item.cupos}</Text>
            </View>
            {item.filas.map(f => !!f.participante && (
              <Text
                key={f.id}
                style={[styles.metodoValue, { marginLeft: 8, marginBottom: 2 }, f.estado === 'CANCELADA' && isActive && { textDecorationLine: 'line-through', color: colors.inkMuted ?? '#9B9083' }]}
                numberOfLines={1}
              >
                {f.participante}
              </Text>
            ))}
          </View>
        ) : !!item.participante && (
          <View style={styles.metodoRow}>
            <Text style={styles.metodoLabel}>Participante:</Text>
            <Text style={styles.metodoValue} numberOfLines={1}>{item.participante}</Text>
          </View>
        )}

        {item.metodoPago && (
          <View style={styles.metodoRow}>
            <Text style={styles.metodoLabel}>Pago:</Text>
            <Text style={styles.metodoValue}>
              {item.metodoPago === 'MERCADO_PAGO' ? 'Mercado Pago' : item.metodoPago === 'LINK' ? 'Link de pago' : 'Efectivo'}
            </Text>
          </View>
        )}

        {puedeCalendario && (
          <TouchableOpacity style={styles.calBtn} onPress={() => handleCalendario(item)}>
            <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <Rect x={3} y={5} width={18} height={16} rx={2} />
              <Path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
            </Svg>
            <Text style={styles.calBtnText}>Agregar al calendario</Text>
          </TouchableOpacity>
        )}

        {isActive && (
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => handleCancel(item)}
          >
            <Text style={styles.cancelBtnText}>Cancelar reserva</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <>
    <FlatList
      style={styles.container}
      data={reservas}
      keyExtractor={item => item.key}
      renderItem={renderReserva}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
      ListEmptyComponent={
        loading ? (
          <Text style={styles.emptyText}>Cargando…</Text>
        ) : (
          <View style={styles.empty}>
            <LogoAntologico theme="light" width={120} />
            <Text style={styles.emptyTitle}>No tenés reservas todavía</Text>
            <Text style={styles.emptySubtitle}>
              Explorá espacios y reservá tu lugar en un taller.
            </Text>
          </View>
        )
      }
    />
    <CustomAlert
      visible={alertConfig.visible}
      title={alertConfig.title}
      message={alertConfig.message}
      buttons={alertConfig.buttons}
      vertical={alertConfig.vertical}
      onClose={() => setAlertConfig(c => ({ ...c, visible: false }))}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface0 },
  list: { padding: spacing.base, paddingBottom: spacing['3xl'] },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  espacioName: { fontSize: 11, fontWeight: '600', color: colors.inkLight, textTransform: 'uppercase', letterSpacing: 0.5 },
  wsName: { fontSize: 16, fontWeight: '600', color: colors.ink, marginTop: 2 },
  wsDate: { fontSize: 13, color: colors.inkMuted, marginBottom: 6 },
  metodoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  metodoLabel: { fontSize: 12, color: colors.inkLight, marginRight: 4 },
  metodoValue: { fontSize: 12, fontWeight: '500', color: colors.ink },
  statusBadge: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontSize: 11, fontWeight: '600' },
  dateChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dateChip: { backgroundColor: colors.surface100, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 3 },
  dateChipPast: { opacity: 0.45 },
  dateChipText: { fontSize: 11, color: colors.ink },
  calBtn: {
    flexDirection: 'row', gap: 6, justifyContent: 'center',
    borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md,
    paddingVertical: 8, alignItems: 'center', marginTop: spacing.sm,
  },
  calBtnText: { color: colors.primary, fontSize: 13, fontWeight: '500' },
  cancelBtn: {
    borderWidth: 1, borderColor: colors.red, borderRadius: radius.md,
    paddingVertical: 8, alignItems: 'center', marginTop: spacing.sm,
  },
  cancelBtnText: { color: colors.red, fontSize: 13, fontWeight: '500' },
  empty: { alignItems: 'center', paddingTop: spacing['4xl'] },
  emptyIcon: { fontSize: 48, marginBottom: spacing.md },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: colors.ink },
  emptySubtitle: { fontSize: 14, color: colors.inkMuted, textAlign: 'center', marginTop: 4, paddingHorizontal: spacing.xl },
  emptyText: { textAlign: 'center', color: colors.inkMuted, marginTop: spacing['3xl'] },
  authPrompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.surface0 },
  authIcon: { fontSize: 48, marginBottom: spacing.md },
  authTitle: { fontSize: 20, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  authText: { fontSize: 14, color: colors.inkMuted, marginBottom: spacing.xl },
  authBtn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing['2xl'], paddingVertical: 12 },
  authBtnText: { color: colors.white, fontWeight: '600', fontSize: 15 },
});
