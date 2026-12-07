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
  EmailAuthProvider,
  signInWithCredential,
  linkWithCredential,
  signOut,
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
import { prepararNombres, actualizarPerfil } from '../services/perfil';

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';

export default function LoginScreen() {
  const [mode, setMode]         = useState('login');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nombre, setNombre]     = useState('');
  const [apellido, setApellido] = useState('');
  const [telefono, setTelefono] = useState('');
  const [loading, setLoading]   = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [terminos, setTerminos] = useState(null);
  const [aceptoTerminos, setAceptoTerminos] = useState(false);
  // Una sola cuenta por email: credencial de Google pendiente de vincular a una
  // cuenta que ya tiene contraseña (se vincula al ingresar con esa contraseña).
  const [pendingGoogle, setPendingGoogle] = useState(null);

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
      const credential = await googleCredential();
      if (credential) await signInWithCredential(getAuth(), credential);
    } catch (err) {
      if (err.code === 'auth/account-exists-with-different-credential') {
        // El email ya tiene cuenta con contraseña: se pide la contraseña una vez
        // y, al ingresar, se le agrega Google a esa misma cuenta.
        const existingEmail = err.customData?.email || '';
        setPendingGoogle(GoogleAuthProvider.credentialFromError(err));
        setMode('login');
        if (existingEmail) setEmail(existingEmail);
        setPassword('');
        showAlert('Ya tenés una cuenta',
          `${existingEmail || 'Ese email'} ya tiene una cuenta con contraseña. Ingresá tu contraseña y tocá Ingresar: vamos a vincular Google a esa misma cuenta.`);
      } else if (err.code !== 'SIGN_IN_CANCELLED' && err.code !== '12501') {
        showAlert('Error', err.message || 'No se pudo iniciar con Google');
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function googleCredential() {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response) || !response.data?.idToken) return null;
    prepararNombres(response.data.user?.givenName, response.data.user?.familyName);
    return GoogleAuthProvider.credential(response.data.idToken);
  }

  // Registro con un email que ya entró con Google: entra con Google y le agrega
  // la contraseña a esa misma cuenta, sin crear otra.
  async function addPasswordWithGoogle() {
    const wanted = email.trim().toLowerCase();
    setGoogleLoading(true);
    try {
      try { await GoogleSignin.signOut(); } catch (_) {}
      const credential = await googleCredential();
      if (!credential) return;
      const { user } = await signInWithCredential(getAuth(), credential);
      if ((user.email || '').toLowerCase() !== wanted) {
        await signOut(getAuth()).catch(() => {});
        showAlert('Otra cuenta de Google', `Elegí la cuenta de Google de ${email.trim()}.`);
        return;
      }
      try {
        await linkWithCredential(user, EmailAuthProvider.credential(email.trim(), password));
      } catch (e) {
        if (e.code !== 'auth/provider-already-linked') throw e;
      }
      if (terminos && aceptoTerminos) await aceptarTerminos(terminos.version).catch(() => {});
    } catch (err) {
      if (err.code === 'auth/account-exists-with-different-credential') {
        setMode('login');
        showAlert('Ya tenés contraseña', 'Ese email ya tiene una cuenta con contraseña. Iniciá sesión con ella.');
      } else if (err.code !== 'SIGN_IN_CANCELLED' && err.code !== '12501') {
        showAlert('Error', err.message || 'No se pudo vincular la cuenta.');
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
        if (!nombre.trim() || !apellido.trim()) {
          showAlert('Completá tu nombre', 'El nombre y el apellido son requeridos para crear tu cuenta.');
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
        prepararNombres(nombre, apellido);
        const { user } = await createUserWithEmailAndPassword(getAuth(), email.trim(), password);
        await updateProfile(user, { displayName: `${nombre.trim()} ${apellido.trim()}` });
        actualizarPerfil(user.uid, { nombre: nombre.trim(), apellido: apellido.trim() }).catch(() => {});
        if (terminos) await aceptarTerminos(terminos.version).catch(() => {});
      } else {
        const { user } = await signInWithEmailAndPassword(getAuth(), email.trim(), password);
        if (pendingGoogle) {
          try { await linkWithCredential(user, pendingGoogle); } catch (_) { /* ya estaba vinculada */ }
          setPendingGoogle(null);
        }
      }
    } catch (err) {
      if (mode === 'register' && err.code === 'auth/email-already-in-use') {
        showAlert('Ese email ya tiene una cuenta',
          `${email.trim()} ya está registrado. Si lo creaste con Google, entrá con Google y le agregamos esta contraseña: vas a poder ingresar de las dos formas.`,
          [
            { text: 'Continuar con Google', onPress: addPasswordWithGoogle },
            { text: 'Iniciar sesión', onPress: () => setMode('login') },
          ]);
        setLoading(false);
        return;
      }
      const msg = err.code === 'auth/user-not-found'      ? 'No existe una cuenta con ese email.'
                : err.code === 'auth/wrong-password'       ? 'Contraseña incorrecta.'
                : err.code === 'auth/invalid-credential'   ? 'Email o contraseña incorrectos. Si te registraste con Google, usá «Continuar con Google».'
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
              <Text style={styles.label}>Nombre *</Text>
              <TextInput
                style={styles.input}
                placeholder="Tu nombre"
                placeholderTextColor="rgba(255,255,255,0.5)"
                value={nombre}
                onChangeText={setNombre}
                autoCapitalize="words"
                autoComplete="given-name"
                textContentType="givenName"
              />

              <Text style={styles.label}>Apellido *</Text>
              <TextInput
                style={styles.input}
                placeholder="Tu apellido"
                placeholderTextColor="rgba(255,255,255,0.5)"
                value={apellido}
                onChangeText={setApellido}
                autoCapitalize="words"
                autoComplete="family-name"
                textContentType="familyName"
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
