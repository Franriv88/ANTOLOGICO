import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createDrawerNavigator, DrawerContentScrollView } from '@react-navigation/drawer';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import CustomAlert from '../components/CustomAlert';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { signOut } from 'firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { getAuth } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius } from '../lib/theme';
import { LogoAntologico, IconAntologico } from '../components/LogoAntologico';
import { HomeIcon, CalendarIcon, UserIcon, LogoutIcon, QRIcon, AntologicoSpinner, BellIcon } from '../components/Icons';
import { olvidarDispositivo } from '../lib/notificaciones';
import { versionInstalada } from '../lib/version';
import { olvidarActividad } from '../lib/inactividad';

const CTA_URL = 'https://www.antologico.app/registro';

import InicioScreen from '../screens/InicioScreen';
import EspacioScreen from '../screens/EspacioScreen';
import BookingScreen from '../screens/BookingScreen';
import MisReservasScreen from '../screens/MisReservasScreen';
import PerfilScreen from '../screens/PerfilScreen';
import QRScannerScreen from '../screens/QRScannerScreen';
import NotificacionesScreen from '../screens/NotificacionesScreen';
import LoginScreen from '../screens/LoginScreen';

const Stack = createNativeStackNavigator();
const Drawer = createDrawerNavigator();

function CoralHeader({ navigation }) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={['#E85D4A', '#C4412F']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.header, { paddingTop: insets.top + 12 }]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => navigation.openDrawer()}
            activeOpacity={0.7}
            style={styles.hamburgerBtn}
          >
            <View style={styles.hamburgerLine} />
            <View style={styles.hamburgerLine} />
            <View style={styles.hamburgerLine} />
          </TouchableOpacity>
          <IconAntologico size={34} />
          <Text style={styles.headerTitle}>Antológico</Text>
        </View>
        <TouchableOpacity
          style={styles.headerQrBtn}
          onPress={() => navigation.navigate('QRScanner')}
          activeOpacity={0.7}
        >
          <QRIcon size={18} color="#FFFFFF" />
          <Text style={styles.headerQrText}>QR</Text>
        </TouchableOpacity>
      </View>
    </LinearGradient>
  );
}

function CustomDrawerContent(props) {
  const { navigation } = props;
  const activeRoute = props.state.routes[props.state.index]?.name;
  const [alertConfig, setAlertConfig] = React.useState({ visible: false, title: '', message: '', buttons: [] });

  function handleLogout() {
    navigation.closeDrawer();
    setAlertConfig({
      visible: true,
      title: 'Cerrar sesión',
      message: '¿Seguro que querés cerrar sesión?',
      buttons: [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar sesión',
          style: 'destructive',
          onPress: async () => {
            try {
              await olvidarDispositivo(getAuth().currentUser?.uid).catch(() => {});
              await olvidarActividad();
              await GoogleSignin.signOut().catch(() => {});
              await signOut(getAuth());
            } catch {}
          },
        },
      ],
    });
  }

  const menuItems = [
    { key: 'Inicio', label: 'Inicio', Icon: HomeIcon },
    { key: 'MisReservas', label: 'Mis reservas', Icon: CalendarIcon },
    { key: 'Perfil', label: 'Mi perfil', Icon: UserIcon },
    { key: 'Notificaciones', label: 'Notificaciones', Icon: BellIcon },
  ];

  return (
    <DrawerContentScrollView {...props} contentContainerStyle={styles.drawerScroll}>
      <View style={styles.drawerHeader}>
        <View style={styles.drawerLogoRow}>
          <IconAntologico size={28} />
          <Text style={styles.drawerBrand}>Antológico</Text>
        </View>
        <TouchableOpacity onPress={() => navigation.closeDrawer()} activeOpacity={0.7}>
          <Text style={styles.drawerClose}>✕</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.drawerMenu}>
        {menuItems.map(item => {
          const active = activeRoute === item.key;
          const iconColor = active ? colors.primary : colors.inkLight;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.drawerItem, active && styles.drawerItemActive]}
              onPress={() => navigation.navigate(item.key)}
              activeOpacity={0.7}
            >
              <View style={styles.drawerIconBox}>
                <item.Icon size={20} color={iconColor} />
              </View>
              <Text style={[styles.drawerItemLabel, active && styles.drawerItemTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.drawerFooter}>
        {/* Antes era un aviso fijo al pie de Inicio, que tapaban los botones del celular */}
        <TouchableOpacity
          style={styles.drawerCta}
          onPress={() => Linking.openURL(CTA_URL).catch(() => {})}
          activeOpacity={0.8}
          accessibilityRole="link"
        >
          <Text style={styles.drawerCtaTitle}>¿Querés tu propio espacio Antológico?</Text>
          <Text style={styles.drawerCtaText}>Publicá tus talleres, gestioná reservas y cobrá online.</Text>
          <Text style={styles.drawerCtaLink}>Creá tu cuenta profesional  →</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.drawerItem}
          onPress={handleLogout}
          activeOpacity={0.7}
        >
          <View style={styles.drawerIconBox}>
            <LogoutIcon size={20} color={colors.inkLight} />
          </View>
          <Text style={styles.drawerItemLabel}>Cerrar sesión</Text>
        </TouchableOpacity>
        <Text style={styles.drawerVersion}>{versionInstalada()}</Text>
      </View>
      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig(c => ({ ...c, visible: false }))}
      />
    </DrawerContentScrollView>
  );
}

function DrawerScreens() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        header: ({ navigation }) => <CoralHeader navigation={navigation} />,
        drawerType: 'slide',
        overlayColor: 'rgba(0,0,0,0.45)',
        drawerStyle: {
          backgroundColor: colors.white,
          width: 260,
        },
      }}
    >
      <Drawer.Screen name="Inicio" component={InicioScreen} />
      <Drawer.Screen name="MisReservas" component={MisReservasScreen} options={{ title: 'Mis reservas' }} />
      <Drawer.Screen name="Perfil" component={PerfilScreen} options={{ title: 'Mi perfil' }} />
      <Drawer.Screen name="Notificaciones" component={NotificacionesScreen} options={{ title: 'Notificaciones' }} />
    </Drawer.Navigator>
  );
}

function BlockedScreen() {
  return (
    <LinearGradient
      colors={['#E85D4A', '#C4412F', '#8C2E1F']}
      locations={[0, 0.48, 1]}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={styles.blockedContainer}
    >
      <View style={styles.blockedIcon}>
        <Text style={styles.blockedIconText}>⊘</Text>
      </View>
      <Text style={styles.blockedTitle}>Acceso suspendido</Text>
      <Text style={styles.blockedText}>
        Tu acceso a la app fue suspendido por el administrador de la plataforma. Si creés que es un error, contactá al soporte.
      </Text>
    </LinearGradient>
  );
}

export default function AppNavigator() {
  const { user, loading, blocked } = useAuth();

  if (loading) {
    return (
      <LinearGradient
        colors={['#E85D4A', '#C4412F', '#8C2E1F']}
        locations={[0, 0.48, 1]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.loading}
      >
        <AntologicoSpinner width={280} theme="coral" />
      </LinearGradient>
    );
  }

  if (blocked) {
    return <BlockedScreen />;
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface0 },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontWeight: '600', fontSize: 16 },
        headerShadowVisible: false,
        headerBackTitle: '',
      }}
    >
      {!user ? (
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ headerShown: false }}
        />
      ) : (
        <>
          <Stack.Screen
            name="DrawerScreens"
            component={DrawerScreens}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Espacio"
            component={EspacioScreen}
            options={({ route }) => ({
              title: route.params?.nombre || 'Espacio',
            })}
          />
          <Stack.Screen
            name="Booking"
            component={BookingScreen}
            options={{ title: 'Reservar' }}
          />
          <Stack.Screen
            name="QRScanner"
            component={QRScannerScreen}
            options={{
              title: 'Escanear QR',
              headerStyle: { backgroundColor: '#000' },
              headerTintColor: '#fff',
              headerShadowVisible: false,
            }}
          />
        </>
      )}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  blockedIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  blockedIconText: {
    fontSize: 32,
    color: '#fff',
  },
  blockedTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 10,
    textAlign: 'center',
  },
  blockedText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    lineHeight: 20,
  },
  header: {
    paddingHorizontal: spacing.base,
    paddingBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hamburgerBtn: {
    width: 28,
    height: 22,
    justifyContent: 'space-between',
    marginRight: 4,
  },
  hamburgerLine: {
    height: 2.5,
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerQrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  headerQrText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  drawerScroll: {
    flex: 1,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  drawerLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerBrand: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  drawerClose: {
    fontSize: 20,
    color: colors.inkMuted,
    paddingHorizontal: 4,
  },
  drawerMenu: {
    flex: 1,
    paddingTop: spacing.md,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.base,
    paddingVertical: 14,
    borderRadius: radius.md,
    marginHorizontal: spacing.sm,
  },
  drawerItemActive: {
    backgroundColor: 'rgba(232, 93, 74, 0.08)',
  },
  drawerIconBox: {
    width: 24,
    alignItems: 'center',
  },
  drawerItemLabel: {
    fontSize: 15,
    color: colors.ink,
    fontWeight: '500',
  },
  drawerItemTextActive: {
    color: colors.primary,
  },
  drawerFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  drawerCta: {
    marginHorizontal: spacing.base,
    marginBottom: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface100,
    borderRadius: radius.lg,
  },
  drawerCtaTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 2,
  },
  drawerCtaText: {
    fontSize: 12,
    color: colors.inkMuted,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  drawerCtaLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  drawerVersion: {
    fontSize: 12,
    color: colors.inkLight,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});
