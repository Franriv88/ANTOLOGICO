import { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl, Image, TextInput, ScrollView, useWindowDimensions,
} from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, spacing, radius } from '../lib/theme';
import { useAuth } from '../context/AuthContext';
import { LogoAntologico } from '../components/LogoAntologico';
import { QRIcon } from '../components/Icons';
import * as api from '../services/api';
import { listarSeguidos } from '../lib/seguidos';

const FOLLOWS_KEY = '@antologico_follows';

function userFollowsKey(uid) {
  return uid ? `${FOLLOWS_KEY}_${uid}` : FOLLOWS_KEY;
}

async function getFollows(uid) {
  try {
    const raw = await AsyncStorage.getItem(userFollowsKey(uid));
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}
async function saveFollows(ids, uid) {
  try { await AsyncStorage.setItem(userFollowsKey(uid), JSON.stringify(ids)); } catch {}
}

// Tamaño de las tarjetas de "Mis espacios": 3 por fila (normal) o 2 por fila
// (grandes, más fáciles de leer y tocar). Se recuerda en el celular.
const TAMANO_KEY = '@antologico_tarjetas_grandes';
const GAP = spacing.md;

function GridIcon({ cols, color }) {
  const n = cols === 3 ? [0, 1, 2] : [0, 1];
  const lado = cols === 3 ? 4 : 6.5;
  const paso = cols === 3 ? 6 : 8.5;
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18">
      {n.map(f => n.map(c => (
        <Rect key={`${f}${c}`} x={1 + c * paso} y={1 + f * paso} width={lado} height={lado} rx={1} fill={color} />
      )))}
    </Svg>
  );
}

export default function InicioScreen({ navigation }) {
  const { user } = useAuth();
  const [follows, setFollows]       = useState([]);
  const [espacios, setEspacios]     = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch]         = useState('');
  const [grandes, setGrandes]       = useState(false);
  const { width } = useWindowDimensions();

  useEffect(() => {
    AsyncStorage.getItem(TAMANO_KEY).then(v => setGrandes(v === '1')).catch(() => {});
  }, []);
  function cambiarTamano(g) {
    setGrandes(g);
    AsyncStorage.setItem(TAMANO_KEY, g ? '1' : '0').catch(() => {});
  }

  // Ancho exacto de cada tarjeta para que entren 3 (o 2) por fila.
  const cols = grandes ? 2 : 3;
  const anchoTarjeta = Math.floor((width - spacing.base * 2 - GAP * (cols - 1)) / cols);
  const logo = grandes ? 84 : 56;

  const firstName = user?.displayName?.split(' ')[0] || 'Usuario';

  const loadFollows = useCallback(async () => {
    const ids = await listarSeguidos(user?.uid);
    setFollows(ids);
    if (ids.length) {
      try {
        const data = await api.espacios.getPublicBatch(ids);
        setEspacios(data);
      } catch { setEspacios([]); }
    } else {
      setEspacios([]);
    }
  }, [user?.uid]);

  useFocusEffect(useCallback(() => { loadFollows(); }, [loadFollows]));

  async function onRefresh() {
    setRefreshing(true);
    await loadFollows();
    setRefreshing(false);
  }

  const filtered = search.trim()
    ? espacios.filter(e => e.nombre?.toLowerCase().includes(search.toLowerCase()))
    : espacios;

  return (
    <View style={styles.container}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Greeting */}
        <Text style={styles.greeting}>
          Hola, <Text style={styles.greetingName}>{firstName}</Text>
        </Text>

        {follows.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconBox}>
              <LogoAntologico theme="light" width={240} />
            </View>
            <Text style={styles.emptyTitle}>No seguís ningún espacio</Text>
            <Text style={styles.emptyText}>
              Escaneá un código QR o visitá la página de un espacio para empezar a seguirlo.
            </Text>
            <TouchableOpacity
              style={styles.scanBtn}
              onPress={() => navigation.navigate('QRScanner')}
              activeOpacity={0.8}
            >
              <QRIcon size={18} color={colors.white} />
              <Text style={styles.scanBtnText}>Escanear QR de un espacio</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Search */}
            <View style={styles.searchRow}>
              <TextInput
                style={styles.searchInput}
                placeholder="Buscar espacio…"
                placeholderTextColor={colors.inkLight}
                value={search}
                onChangeText={setSearch}
              />
            </View>

            {/* Spaces section */}
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>MIS ESPACIOS</Text>
              <View style={styles.sizeToggle} accessibilityRole="radiogroup" accessibilityLabel="Tamaño de las tarjetas">
                {[false, true].map(g => (
                  <TouchableOpacity
                    key={String(g)}
                    style={[styles.sizeBtn, grandes === g && styles.sizeBtnActive]}
                    onPress={() => cambiarTamano(g)}
                    activeOpacity={0.7}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: grandes === g }}
                    accessibilityLabel={g ? 'Tarjetas grandes, dos por fila' : 'Tarjetas normales, tres por fila'}
                    hitSlop={6}
                  >
                    <GridIcon cols={g ? 2 : 3} color={grandes === g ? colors.primary : colors.inkLight} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={styles.spacesGrid}>
              {/* Agregar: siempre primero, para no tener que bajar a buscarlo */}
              <TouchableOpacity
                style={[styles.addCard, { width: anchoTarjeta }]}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('QRScanner')}
                accessibilityLabel="Agregar un espacio escaneando su código QR"
              >
                <View style={[styles.addIconBox, { width: logo, height: logo, borderRadius: logo / 2 }]}>
                  <Text style={[styles.addIcon, grandes && { fontSize: 34 }]}>+</Text>
                </View>
                <Text style={[styles.addText, grandes && styles.textGrande]}>Agregar</Text>
              </TouchableOpacity>

              {filtered.map(item => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.card, { width: anchoTarjeta }]}
                  activeOpacity={0.7}
                  onPress={() => navigation.navigate('Espacio', { espacioId: item.id, nombre: item.nombre })}
                  accessibilityLabel={item.nombre}
                >
                  {item.logoUrl ? (
                    <Image source={{ uri: item.logoUrl }} style={[styles.cardLogo, { width: logo, height: logo, borderRadius: logo / 2 }]} />
                  ) : (
                    <View style={[styles.cardInitialBox, { width: logo, height: logo, borderRadius: logo / 2 }]}>
                      <Text style={[styles.cardInitial, grandes && { fontSize: 32 }]}>{item.nombre?.[0]?.toUpperCase()}</Text>
                    </View>
                  )}
                  {/* Hasta dos líneas; si una palabra no entra, la letra se achica un poco */}
                  <Text
                    style={[styles.cardName, grandes && styles.textGrande]}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {item.nombre}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  content: {
    paddingBottom: spacing.md,
    flexGrow: 1,
  },
  greeting: {
    fontSize: 16,
    color: colors.ink,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing.sm,
  },
  greetingName: {
    fontWeight: '700',
  },
  searchRow: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.md,
  },
  searchInput: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0.8,
  },
  sizeToggle: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: colors.surface100,
    borderRadius: radius.md,
    padding: 3,
  },
  sizeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  sizeBtnActive: {
    backgroundColor: colors.white,
  },
  spacesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.base,
    gap: GAP,
    paddingBottom: spacing.xl,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  cardLogo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surface100,
    marginBottom: spacing.sm,
  },
  cardInitialBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surface200,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  cardInitial: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.ink,
  },
  cardName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    lineHeight: 17,
  },
  textGrande: {
    fontSize: 17,
    lineHeight: 22,
  },
  addCard: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.ocre,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  addIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  addIcon: {
    fontSize: 24,
    color: colors.inkLight,
    fontWeight: '300',
  },
  addText: {
    fontSize: 13,
    color: colors.inkMuted,
    fontWeight: '500',
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: spacing['2xl'],
    paddingTop: spacing['2xl'],
  },
  emptyIconBox: {
    marginBottom: spacing.xl,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontSize: 14,
    color: colors.inkMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: spacing.xl,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  scanBtnIcon: {
    fontSize: 18,
    color: colors.white,
  },
  scanBtnText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '600',
  },
});

export { getFollows, saveFollows, FOLLOWS_KEY };
