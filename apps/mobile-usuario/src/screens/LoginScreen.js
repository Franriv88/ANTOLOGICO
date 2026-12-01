import { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView,
  Dimensions,
} from 'react-native';
import { AntologicoButtonSpinner, EyeIcon, EyeOffIcon } from '../components/Icons';
import CustomAlert from '../components/CustomAlert';
import { LinearGradient } from 'expo-linear-gradient';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  GoogleAuthProvider,
  signInWithCredential,
} from 'firebase/auth';
import {
  GoogleSignin,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';
import { getAuth } from '../lib/firebase';
import { colors, spacing, radius } from '../lib/theme';
import { LogoAntologico } from '../components/LogoAntologico';
import { TerminosCheckbox } from '../components/Terminos';
import { obtenerTerminos, aceptarTerminos } from '../services/terminos';

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';

export default function LoginScreen() {
  const [mode, setMode]         = useState('login');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nombre, setNombre]     = useState('');
  const [telefono, setTelefono] = useState('');
  const [loading, setLoading]   = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [terminos, setTerminos] = useState(null);
  const [aceptoTerminos, setAceptoTerminos] = useState(false);

  useEffect(() => {
    if (mode === 'register' && !terminos) obtenerTerminos().then(setTerminos);
  }, [mode]);
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });
  function showAlert(title, message, buttons = [{ text: 'OK' }]) {
    setAlertConfig({ visible: true, title, message, buttons });
  }

  useEffect(() => {
    GoogleSignin.configure({
      webClientId: GOOGLE_WEB_CLIENT_ID,
    });
  }, []);

  async function handleGoogleAuth() {
    if (!GOOGLE_WEB_CLIENT_ID) {
      showAlert(
        'Google Auth no configurado',
        'Falta agregar EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID en el archivo .env',
      );
      return;
    }
    setGoogleLoading(true);
    try {
      await GoogleSignin.hasPlayServices();
      const response = await GoogleSignin.signIn();

      if (isSuccessResponse(response)) {
        const { idToken } = response.data;
        if (idToken) {
          const credential = GoogleAuthProvider.credential(idToken);
          await signInWithCredential(getAuth(), credential);
        }
      }
    } catch (err) {
      if (err.code !== 'SIGN_IN_CANCELLED') {
        showAlert('Error', err.message || 'No se pudo iniciar con Google');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleEmailAuth() {
    if (!email.trim() || !password.trim()) {
      showAlert('Completá los campos', 'Email y contraseña son requeridos.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'register') {
        if (!nombre.trim()) {
          showAlert('Completá tu nombre', 'El nombre es requerido para crear tu cuenta.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          showAlert('Error', 'Las contraseñas no coinciden.');
          setLoading(false);
          return;
        }
        if (terminos && !aceptoTerminos) {
          showAlert('Términos y condiciones', 'Para crear tu cuenta tenés que aceptar los términos y condiciones.');
          setLoading(false);
          return;
        }
        const { user } = await createUserWithEmailAndPassword(getAuth(), email.trim(), password);
        await updateProfile(user, { displayName: nombre.trim() });
        if (terminos) await aceptarTerminos(terminos.version).catch(() => {});
      } else {
        await signInWithEmailAndPassword(getAuth(), email.trim(), password);
      }
    } catch (err) {
      const msg = err.code === 'auth/user-not-found'      ? 'No existe una cuenta con ese email.'
                : err.code === 'auth/wrong-password'       ? 'Contraseña incorrecta.'
                : err.code === 'auth/invalid-credential'   ? 'Email o contraseña incorrectos.'
                : err.code === 'auth/email-already-in-use' ? 'Ese email ya tiene una cuenta. Iniciá sesión.'
                : err.code === 'auth/weak-password'        ? 'La contraseña debe tener al menos 6 caracteres.'
                : err.message;
      showAlert('Error', msg);
    } finally {
      setLoading(false);
    }
  }

  const isLogin = mode === 'login';

  return (
    <LinearGradient
      colors={['#E85D4A', '#C4412F', '#8C2E1F']}
      locations={[0, 0.48, 1]}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={styles.gradient}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.headerBox}>
            <Text style={styles.title}>
              {isLogin ? 'Bienvenido de vuelta' : 'Creá tu cuenta'}
            </Text>
            <Text style={styles.subtitle}>
              {isLogin
                ? 'Ingresá para ver tus espacios y reservas.'
                : 'Es gratis y te toma 30 segundos.'}
            </Text>
          </View>

          {/* Google button */}
          <TouchableOpacity
            style={styles.googleBtn}
            onPress={handleGoogleAuth}
            disabled={googleLoading}
            activeOpacity={0.8}
          >
            {googleLoading ? (
              <AntologicoButtonSpinner size={24} />
            ) : (
              <>
                <GoogleIcon />
                <Text style={styles.googleBtnText}>Continuar con Google</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>o</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Form */}
          {!isLogin && (
            <>
              <Text style={styles.label}>Nombre completo *</Text>
              <TextInput
                style={styles.input}
                placeholder="Tu nombre"
                placeholderTextColor="rgba(255,255,255,0.5)"
                value={nombre}
                onChangeText={setNombre}
                autoCapitalize="words"
              />

              <Text style={styles.label}>Teléfono</Text>
              <TextInput
                style={styles.input}
                placeholder="+54 9 11 1234-5678"
                placeholderTextColor="rgba(255,255,255,0.5)"
                value={telefono}
                onChangeText={setTelefono}
                keyboardType="phone-pad"
              />
            </>
          )}

          <Text style={styles.label}>Email *</Text>
          <TextInput
            style={styles.input}
            placeholder="tu@email.com"
            placeholderTextColor="rgba(255,255,255,0.5)"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={styles.label}>Contraseña *</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.inputFlex}
              placeholder={isLogin ? '••••••••' : 'Mínimo 6 caracteres'}
              placeholderTextColor="rgba(255,255,255,0.5)"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
            />
            <TouchableOpacity
              onPress={() => setShowPass(!showPass)}
              style={styles.eyeBtn}
              activeOpacity={0.6}
            >
              {showPass
                ? <EyeOffIcon size={20} color="rgba(255,255,255,0.7)" />
                : <EyeIcon size={20} color="rgba(255,255,255,0.7)" />}
            </TouchableOpacity>
          </View>

          {!isLogin && (
            <>
              <Text style={styles.label}>Confirmar contraseña *</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.inputFlex}
                  placeholder="Repetí tu contraseña"
                  placeholderTextColor="rgba(255,255,255,0.5)"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showConfirm}
                />
                <TouchableOpacity
                  onPress={() => setShowConfirm(!showConfirm)}
                  style={styles.eyeBtn}
                  activeOpacity={0.6}
                >
                  {showConfirm
                    ? <EyeOffIcon size={20} color="rgba(255,255,255,0.7)" />
                    : <EyeIcon size={20} color="rgba(255,255,255,0.7)" />}
                </TouchableOpacity>
              </View>
              <TerminosCheckbox vigente={terminos} checked={aceptoTerminos} onChange={setAceptoTerminos} />
            </>
          )}

          {/* Submit */}
          <TouchableOpacity
            style={[styles.btn, loading && styles.btnDisabled]}
            onPress={handleEmailAuth}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <AntologicoButtonSpinner size={24} />
            ) : (
              <Text style={styles.btnText}>
                {isLogin ? 'Ingresar' : 'Crear cuenta'}
              </Text>
            )}
          </TouchableOpacity>

          {/* Toggle */}
          <TouchableOpacity
            onPress={() => setMode(isLogin ? 'register' : 'login')}
            style={styles.toggleBtn}
          >
            <Text style={styles.toggleText}>
              {isLogin
                ? '¿No tenés cuenta? '
                : '¿Ya tenés cuenta? '}
              <Text style={styles.toggleTextBold}>
                {isLogin ? 'Creá una' : 'Iniciá sesión'}
              </Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig(c => ({ ...c, visible: false }))}
      />
    </LinearGradient>
  );
}

function GoogleIcon() {
  return (
    <View style={styles.googleIconBox}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#fff' }}>G</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing['3xl'],
  },

  headerBox: {
    marginBottom: spacing.xl,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.7)',
  },

  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.xl,
    paddingVertical: 14,
    marginBottom: spacing.md,
  },
  googleIconBox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  dividerText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
  },

  label: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 6,
    marginLeft: 2,
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: 14,
    fontSize: 15,
    color: '#FFFFFF',
    marginBottom: spacing.md,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  inputFlex: {
    flex: 1,
    paddingHorizontal: spacing.base,
    paddingVertical: 14,
    fontSize: 15,
    color: '#FFFFFF',
  },
  eyeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },

  btn: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
  },

  toggleBtn: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  toggleText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
  },
  toggleTextBold: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
