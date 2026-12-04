import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Linking, Image, ActivityIndicator,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import CustomAlert from '../components/CustomAlert';
import { colors, spacing, radius } from '../lib/theme';
import { useAuth } from '../context/AuthContext';
import * as api from '../services/api';
import { yaRealizado } from '../lib/talleres';
import { EfectivoIcon, MercadoPagoIcon, LinkIcon } from '../components/Icons';

const MP_WORKER_URL = 'https://antologico-mp.franriv2388.workers.dev';

const PAGO_FASES = {
  enCheckout:  { titulo: 'Completá el pago en Mercado Pago', texto: 'Cuando termines, volvé a la app y confirmamos tu reserva.', icon: 'spinner' },
  verificando: { titulo: 'Confirmando tu pago…', texto: 'Estamos esperando la confirmación de Mercado Pago.', icon: 'spinner' },
  pendiente:   { titulo: 'Pago pendiente de acreditación', texto: 'Apenas Mercado Pago apruebe el pago, tu reserva se confirma sola y te avisamos por email.', icon: 'clock' },
  rechazado:   { titulo: 'El pago no se completó', texto: 'Mercado Pago no aprobó el pago. No se te cobró nada y el cupo sigue libre.', icon: 'error' },
  sinPago:     { titulo: 'No recibimos tu pago', texto: 'Si cerraste Mercado Pago antes de pagar, podés volver a intentarlo.', icon: 'info' },
  reembolsado: { titulo: 'Te devolvimos el pago', texto: 'No pudimos confirmar tu reserva y ya iniciamos la devolución a tu medio de pago.', icon: 'error' },
  timeout:     { titulo: 'Seguimos esperando a Mercado Pago', texto: 'Tu reserva va a aparecer en Mis reservas en cuanto se acredite el pago.', icon: 'clock' },
};

function PagoIcon({ type, color }) {
  if (type === 'spinner') return <ActivityIndicator size="large" color={color} />;
  return (
    <Svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={9} />
      {type === 'clock' && <Polyline points="12 7 12 12 15 14" />}
      {type === 'info' && <><Line x1={12} y1={11} x2={12} y2={16} /><Line x1={12} y1={8} x2={12.01} y2={8} /></>}
      {type === 'error' && <><Line x1={15} y1={9} x2={9} y2={15} /><Line x1={9} y1={9} x2={15} y2={15} /></>}
    </Svg>
  );
}

export default function BookingScreen({ route, navigation }) {
  const { workshop, espacio } = route.params;
  const { user } = useAuth();

  const [nombre, setNombre]         = useState(user?.displayName || '');
  const [email, setEmail]           = useState(user?.email || '');
  const [telefono, setTelefono]     = useState('');
  const [cantidad, setCantidad]     = useState(1);
  const [participantes, setParticipantes] = useState(['']);
  const [metodoPago, setMetodoPago] = useState(null);
  const [loading, setLoading]       = useState(false);
  const [success, setSuccess]       = useState(false);
  const [pago, setPago]             = useState(null); // { ref, initPoint, fase, mensaje }
  const [mpConectado, setMpConectado] = useState(false);
  const pollRef = useRef(null);
  const cuposDisponibles = workshop.cuposDisponibles ?? 0;
  const agotado = cuposDisponibles <= 0;
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });
  function showAlert(title, message, buttons = [{ text: 'OK' }]) {
    setAlertConfig({ visible: true, title, message, buttons });
  }

  const bc = espacio?.brandColors;
  const bcPalette = Array.isArray(bc) ? bc : (bc?.palette ?? []);
  const bcRoles = (!bc || Array.isArray(bc)) ? {} : (bc.roles ?? {});
  const brandPrimary = bcRoles.primary || bcPalette[0] || colors.primary;
  const brandButton = bcRoles.button || brandPrimary;

  const headerImage = workshop.headerType === 'IMAGE' ? workshop.headerValue : null;
  const headerColor = workshop.headerColor || workshop.headerValue || brandPrimary;

  const cobros = espacio?.cobros || {};
  const mp = Array.isArray(workshop.metodosPago) && workshop.metodosPago.length > 0
    ? workshop.metodosPago
    : null;

  const availableMethods = [];
  if (cobros.efectivo && (!mp || mp.includes('efectivo')))
    availableMethods.push({ key: 'EFECTIVO', label: 'Efectivo', Icon: EfectivoIcon });
  if (cobros.mercadoPago && mpConectado && workshop.precio > 0 && (!mp || mp.includes('mercadopago')))
    availableMethods.push({ key: 'MERCADO_PAGO', label: 'Mercado Pago', Icon: MercadoPagoIcon });

  const cobrosLinks = cobros.links ?? [];
  const linkIds = cobros.linksDePago
    ? (mp ? mp.filter(id => id.startsWith('link-')) : cobrosLinks.map(l => `link-${l.id}`))
    : [];
  const visibleLinks = linkIds
    .map(lid => cobrosLinks.find(l => l.id === lid.replace('link-', '')))
    .filter(Boolean);

  useEffect(() => {
    if (!cobros.mercadoPago || !espacio?.id) return;
    let alive = true;
    fetch(`${MP_WORKER_URL}/tenant-mp-config?tenantId=${espacio.id}`)
      .then(r => r.json())
      .then(d => { if (alive) setMpConectado(!!d.connected); })
      .catch(() => {});
    return () => { alive = false; };
  }, [cobros.mercadoPago, espacio?.id]);

  useEffect(() => () => clearTimeout(pollRef.current), []);

  // El cupo lo consume el servidor recién cuando Mercado Pago aprueba el pago;
  // acá solo consultamos hasta que el estado quede resuelto.
  function verificarPago(ref, intento = 1) {
    clearTimeout(pollRef.current);
    if (intento === 1) setPago(p => (p ? { ...p, fase: 'verificando', mensaje: null } : p));
    api.pagos.estado(ref).then((r) => {
      if (r.estado === 'CONFIRMADA') {
        setPago(null);
        setSuccess(true);
        return;
      }
      if (r.estado === 'REEMBOLSADA' || r.estado === 'REEMBOLSO_PENDIENTE') {
        setPago(p => ({ ...p, fase: 'reembolsado', mensaje: r.mensaje }));
        return;
      }
      if (r.mpStatus === 'pending' || r.mpStatus === 'in_process') {
        setPago(p => ({ ...p, fase: 'pendiente' }));
        return;
      }
      if ((r.mpStatus === 'rejected' || r.mpStatus === 'cancelled') && intento >= 2) {
        setPago(p => ({ ...p, fase: 'rechazado' }));
        return;
      }
      if (intento >= 20) {
        setPago(p => ({ ...p, fase: r.mpStatus ? 'timeout' : 'sinPago' }));
        return;
      }
      pollRef.current = setTimeout(() => verificarPago(ref, intento + 1), intento < 5 ? 2000 : 3000);
    }).catch(() => {
      if (intento >= 20) { setPago(p => ({ ...p, fase: 'timeout' })); return; }
      pollRef.current = setTimeout(() => verificarPago(ref, intento + 1), 3000);
    });
  }

  async function abrirCheckout(ref, initPoint) {
    setPago({ ref, initPoint, fase: 'enCheckout' });
    try {
      await WebBrowser.openAuthSessionAsync(initPoint, 'antologico://pago');
    } catch {
      await Linking.openURL(initPoint);
    }
    verificarPago(ref);
  }

  function incrementCantidad() {
    const max = cuposDisponibles;
    if (cantidad < max) {
      const next = cantidad + 1;
      setCantidad(next);
      setParticipantes(prev => {
        const arr = [...prev];
        while (arr.length < next) arr.push('');
        return arr;
      });
    }
  }

  function decrementCantidad() {
    if (cantidad > 1) {
      const next = cantidad - 1;
      setCantidad(next);
      setParticipantes(prev => prev.slice(0, next));
    }
  }

  function updateParticipante(index, value) {
    setParticipantes(prev => {
      const arr = [...prev];
      arr[index] = value;
      return arr;
    });
  }

  async function handleReservar() {
    if (yaRealizado(workshop)) {
      showAlert('Taller finalizado', 'Este taller ya se realizó y no admite nuevas reservas.');
      return;
    }
    if (agotado) {
      showAlert('Cupos agotados', 'Este taller ya no tiene cupos disponibles.');
      return;
    }
    if (!nombre.trim() || !email.trim() || !telefono.trim()) {
      showAlert('Completá los campos', 'Nombre, email y teléfono son obligatorios.');
      return;
    }
    if (cantidad > 1) {
      const empty = participantes.slice(1).some(p => !p.trim());
      if (empty) {
        showAlert('Participantes', 'Completá el nombre de todos los participantes.');
        return;
      }
    }
    if (availableMethods.length > 0 && !metodoPago) {
      showAlert('Método de pago', 'Seleccioná un método de pago.');
      return;
    }

    setLoading(true);
    try {
      const nombresList = [nombre.trim(), ...participantes.slice(1, cantidad).map(p => p.trim())];
      if (metodoPago === 'MERCADO_PAGO') {
        const data = await api.pagos.crear({
          workshopId: workshop.id,
          cantidad,
          nombres: nombresList,
          email: email.trim(),
          telefono: telefono.trim(),
          plataforma: 'mobile',
        });
        if (!data?.initPoint) {
          showAlert('Error', 'No se pudo obtener el enlace de pago de Mercado Pago.');
          return;
        }
        setLoading(false);
        await abrirCheckout(data.ref, data.initPoint);
      } else {
        for (const n of nombresList) {
          await api.reservas.create({
            workshopId: workshop.id,
            nombre: n,
            titular: nombre.trim(),
            email: email.trim(),
            telefono: telefono.trim(),
          });
        }
        setSuccess(true);
      }
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('agotado') || msg.includes('No hay cupos') || msg.includes('Solo quedan')) {
        showAlert('Cupos agotados', msg.includes('Solo quedan') ? msg : 'Este taller ya no tiene cupos disponibles.');
      } else if (err.code === 'functions/internal') {
        showAlert('Error al reservar', 'Intentá de nuevo en unos minutos.');
      } else {
        showAlert('Error al reservar', msg || 'Intentá de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <View style={styles.successContainer}>
        <View style={styles.successBox}>
          <View style={styles.successIconWrap}>
            <Text style={styles.successIcon}>✓</Text>
          </View>
          <Text style={styles.successTitle}>¡Reserva confirmada!</Text>
          <Text style={styles.successText}>
            Tu lugar en <Text style={{ fontWeight: '600' }}>{workshop.nombre}</Text> está asegurado.
          </Text>
          {workshop.fecha && (
            <Text style={styles.successDate}>
              {new Date(workshop.fecha).toLocaleDateString('es-AR', {
                weekday: 'long', day: 'numeric', month: 'long',
              })}
              {workshop.horaInicio ? ` a las ${workshop.horaInicio}` : ''}
            </Text>
          )}
          <TouchableOpacity
            style={[styles.successBtn, { backgroundColor: brandButton }]}
            onPress={() => navigation.navigate('DrawerScreens', { screen: 'MisReservas' })}
          >
            <Text style={styles.successBtnText}>Ver mis reservas</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.successBtnOutline}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.successBtnOutlineText}>Volver al espacio</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (pago) {
    const cfg = PAGO_FASES[pago.fase] ?? PAGO_FASES.verificando;
    const color = cfg.icon === 'error' ? colors.red : brandButton;
    const ocupado = pago.fase === 'verificando';
    const puedeReintentar = pago.fase === 'rechazado' || pago.fase === 'sinPago' || pago.fase === 'enCheckout';
    return (
      <View style={styles.successContainer}>
        <View style={styles.successBox}>
          <View style={[styles.successIconWrap, { backgroundColor: color + '22' }]}>
            <PagoIcon type={cfg.icon} color={color} />
          </View>
          <Text style={styles.successTitle}>{cfg.titulo}</Text>
          <Text style={styles.successText}>{pago.mensaje ? `${pago.mensaje} ${cfg.texto}` : cfg.texto}</Text>
          {!ocupado && (pago.fase === 'pendiente' || pago.fase === 'timeout' || pago.fase === 'enCheckout' || pago.fase === 'sinPago') && (
            <TouchableOpacity
              style={[styles.successBtn, { backgroundColor: brandButton }]}
              onPress={() => verificarPago(pago.ref)}
            >
              <Text style={styles.successBtnText}>Ya pagué, verificar</Text>
            </TouchableOpacity>
          )}
          {!ocupado && puedeReintentar && (
            <TouchableOpacity
              style={styles.successBtnOutline}
              onPress={() => abrirCheckout(pago.ref, pago.initPoint)}
            >
              <Text style={styles.successBtnOutlineText}>Volver a Mercado Pago</Text>
            </TouchableOpacity>
          )}
          {!ocupado && (
            <TouchableOpacity
              style={styles.successBtnOutline}
              onPress={() => { clearTimeout(pollRef.current); navigation.goBack(); }}
            >
              <Text style={styles.successBtnOutlineText}>Volver al espacio</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  const formattedDate = workshop.fecha
    ? new Date(workshop.fecha).toLocaleDateString('es-AR', {
        weekday: 'long', day: 'numeric', month: 'long',
      }).replace(/^\w/, c => c.toUpperCase())
    : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Workshop header */}
      {headerImage ? (
        <View style={styles.wsImageWrap}>
          <Image source={{ uri: headerImage }} style={styles.wsImage} />
          <View style={styles.wsImagePriceBadge}>
            <Text style={styles.wsImagePriceText}>
              $ {Number(workshop.precio || 0).toLocaleString('es-AR')}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Workshop info */}
      <View style={styles.wsInfo}>
        <Text style={styles.wsName}>{workshop.nombre}</Text>
        {formattedDate && (
          <Text style={styles.wsDate}>
            {formattedDate}
            {workshop.horaInicio ? ` · ${workshop.horaInicio}` : ''}
          </Text>
        )}
      </View>

      {/* Cantidad de cupos */}
      <Text style={styles.label}>Cantidad de cupos</Text>
      <View style={styles.quantityRow}>
        <TouchableOpacity
          style={[styles.qtyBtn, cantidad <= 1 && styles.qtyBtnDisabled]}
          onPress={decrementCantidad}
          disabled={cantidad <= 1}
        >
          <Text style={[styles.qtyBtnText, cantidad <= 1 && styles.qtyBtnTextDisabled]}>—</Text>
        </TouchableOpacity>
        <Text style={styles.qtyValue}>{cantidad}</Text>
        <TouchableOpacity
          style={[styles.qtyBtn, cantidad >= cuposDisponibles && styles.qtyBtnDisabled]}
          onPress={incrementCantidad}
          disabled={cantidad >= cuposDisponibles}
        >
          <Text style={styles.qtyBtnText}>+</Text>
        </TouchableOpacity>
        <Text style={styles.qtyLabel}>{cantidad === 1 ? 'cupo' : 'cupos'}</Text>
      </View>

      {/* Participantes */}
      {cantidad === 1 ? (
        <>
          <Text style={styles.label}>Nombre completo *</Text>
          <TextInput
            style={styles.input}
            value={nombre}
            onChangeText={setNombre}
            placeholder="Nombre del participante"
            placeholderTextColor={colors.inkLight}
            autoCapitalize="words"
          />
        </>
      ) : (
        <>
          <Text style={styles.label}>Participante 1 *</Text>
          <TextInput
            style={styles.input}
            value={nombre}
            onChangeText={setNombre}
            placeholder="Nombre del participante"
            placeholderTextColor={colors.inkLight}
            autoCapitalize="words"
          />
          {Array.from({ length: cantidad - 1 }, (_, i) => (
            <View key={i + 1}>
              <Text style={styles.label}>Participante {i + 2} *</Text>
              <TextInput
                style={styles.input}
                value={participantes[i + 1] || ''}
                onChangeText={(val) => updateParticipante(i + 1, val)}
                placeholder="Nombre del participante"
                placeholderTextColor={colors.inkLight}
                autoCapitalize="words"
              />
            </View>
          ))}
        </>
      )}

      <Text style={styles.label}>Email *</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="tu@email.com"
        placeholderTextColor={colors.inkLight}
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <Text style={styles.label}>Teléfono *</Text>
      <TextInput
        style={styles.input}
        value={telefono}
        onChangeText={setTelefono}
        placeholder="+54 9 11 1234-5678"
        placeholderTextColor={colors.inkLight}
        keyboardType="phone-pad"
      />

      {/* Payment methods */}
      {(availableMethods.length > 0 || visibleLinks.length > 0) && (
        <View style={styles.paymentSection}>
          {availableMethods.map(m => (
            <TouchableOpacity
              key={m.key}
              style={[
                styles.paymentBtn,
                metodoPago === m.key && styles.paymentBtnActive,
              ]}
              onPress={() => setMetodoPago(m.key)}
              activeOpacity={0.7}
            >
              <m.Icon size={18} color={colors.ink} />
              <Text style={[
                styles.paymentLabel,
                metodoPago === m.key && styles.paymentLabelActive,
              ]}>{m.label}</Text>
            </TouchableOpacity>
          ))}

          {visibleLinks.map(link => (
            <TouchableOpacity
              key={link.id}
              style={styles.paymentBtn}
              onPress={() => {
                const url = /^https?:\/\//i.test(link.url) ? link.url : `https://${link.url}`;
                Linking.openURL(url).catch(() => showAlert('Error', 'No se pudo abrir el link.'));
              }}
              activeOpacity={0.7}
            >
              <LinkIcon size={16} color={colors.ink} />
              <Text style={styles.paymentLabel}>{link.nombre || 'Link de Pago'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Confirmar reserva */}
      <View style={styles.confirmSection}>
        {workshop.precio > 0 && (
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>
              $ {(Number(workshop.precio || 0) * cantidad).toLocaleString('es-AR')}
            </Text>
          </View>
        )}
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            { backgroundColor: agotado ? colors.border : brandButton },
            (loading || agotado) && { opacity: 0.6 },
          ]}
          onPress={handleReservar}
          disabled={loading || agotado}
          activeOpacity={0.7}
        >
          <Text style={styles.confirmBtnText}>
            {agotado ? 'Agotado' : loading ? 'Reservando...' : metodoPago === 'MERCADO_PAGO' ? 'Pagar con Mercado Pago' : 'Confirmar reserva'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Cancelar */}
      <TouchableOpacity
        style={styles.cancelLink}
        onPress={() => navigation.goBack()}
      >
        <Text style={styles.cancelLinkText}>Cancelar</Text>
      </TouchableOpacity>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface0 },
  content: { paddingBottom: spacing['4xl'] },

  wsImageWrap: {
    height: 200, position: 'relative', backgroundColor: colors.surface200,
  },
  wsImage: { width: '100%', height: 200, resizeMode: 'cover' },
  wsImagePriceBadge: {
    position: 'absolute', top: spacing.md, left: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: radius.md,
    paddingHorizontal: 12, paddingVertical: 5,
  },
  wsImagePriceText: { color: '#fff', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },

  wsInfo: { paddingHorizontal: spacing.base, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  wsName: { fontSize: 20, fontWeight: '700', color: colors.ink },
  wsDate: { fontSize: 13, color: colors.inkMuted, marginTop: 4 },

  label: {
    fontSize: 13, fontWeight: '500', color: colors.inkMuted,
    marginBottom: 6, marginTop: spacing.lg,
    paddingHorizontal: spacing.base,
  },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontSize: 15,
    color: colors.ink,
    marginHorizontal: spacing.base,
  },

  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
  },
  qtyBtn: {
    width: 36, height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  qtyBtnDisabled: { opacity: 0.35 },
  qtyBtnText: { fontSize: 18, fontWeight: '500', color: colors.ink, lineHeight: 20 },
  qtyBtnTextDisabled: { color: colors.inkLight },
  qtyValue: { fontSize: 18, fontWeight: '600', color: colors.ink, minWidth: 24, textAlign: 'center' },
  qtyLabel: { fontSize: 14, color: colors.inkMuted },

  paymentSection: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.base,
    gap: spacing.sm,
  },
  paymentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
  },
  paymentBtnActive: {
    borderColor: colors.ink,
    backgroundColor: colors.surface100,
  },
  paymentIconWrap: { marginRight: 2 },
  paymentLabel: {
    fontSize: 15, fontWeight: '500', color: colors.ink,
  },
  paymentLabelActive: { fontWeight: '600' },

  confirmSection: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.base,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingHorizontal: 4,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.inkMuted,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  confirmBtn: {
    borderRadius: radius.lg,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  cancelLink: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    marginTop: spacing.sm,
  },
  cancelLinkText: { fontSize: 14, color: colors.inkMuted, fontWeight: '500' },

  successContainer: {
    flex: 1, backgroundColor: colors.surface0,
    alignItems: 'center', justifyContent: 'center',
    padding: spacing.xl,
  },
  successBox: { alignItems: 'center' },
  successIconWrap: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: colors.greenBg,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.md,
  },
  successIcon: { fontSize: 32, color: colors.green, fontWeight: '700' },
  successTitle: { fontSize: 20, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  successText: { fontSize: 14, color: colors.inkMuted, textAlign: 'center', lineHeight: 20 },
  successDate: {
    fontSize: 14, fontWeight: '600', color: colors.ink,
    marginTop: spacing.md, textAlign: 'center',
  },
  successBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingHorizontal: spacing['2xl'], paddingVertical: 12,
    marginTop: spacing.xl,
  },
  successBtnText: { color: colors.white, fontWeight: '600', fontSize: 15 },
  successBtnOutline: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing['2xl'], paddingVertical: 12,
    marginTop: spacing.md,
  },
  successBtnOutlineText: { color: colors.inkMuted, fontWeight: '500', fontSize: 14 },
});
