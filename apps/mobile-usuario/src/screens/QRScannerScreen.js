import { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, TextInput,
  Dimensions, Platform, Keyboard, ScrollView,
} from 'react-native';
import CustomAlert from '../components/CustomAlert';
import { AntologicoSpinner, AntologicoButtonSpinner } from '../components/Icons';
import { CameraView, Camera, useCameraPermissions } from 'expo-camera';
import { colors, spacing, radius } from '../lib/theme';
import { LogoAntologico } from '../components/LogoAntologico';
import { QRIcon } from '../components/Icons';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const SCAN_SIZE = Math.min(SCREEN_W * 0.6, 240);

function extractEspacioId(data) {
  const match = data.match(/\/p\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  const subMatch = data.match(/([a-zA-Z0-9-]+)\.antologico\.app/);
  if (subMatch && subMatch[1] !== 'www' && subMatch[1] !== 'admin') {
    return subMatch[1];
  }
  return null;
}

// Cuánto tapa el teclado a la vista `ref`. Se mide en coordenadas de ventana,
// así funciona igual si Android redimensiona la ventana o no (edge-to-edge).
function useKeyboardOverlap(ref) {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (e) => {
      const kbTop = e?.endCoordinates?.screenY;
      const kbH = e?.endCoordinates?.height || 0;
      const node = ref.current;
      if (!node || typeof kbTop !== 'number') { setOverlap(kbH); return; }
      node.measureInWindow((x, y, w, h) => {
        // Dos cálculos (por la posición del teclado y por su alto respecto de la
        // pantalla); se usa el mayor para no quedar nunca tapado por el teclado.
        const byTop = y + h - kbTop;
        const byHeight = kbH - (Dimensions.get('screen').height - (y + h));
        setOverlap(Math.max(0, Math.round(Math.max(byTop, byHeight))));
      });
    };
    const s1 = Keyboard.addListener(showEvt, onShow);
    const s2 = Keyboard.addListener(hideEvt, () => setOverlap(0));
    return () => { s1.remove(); s2.remove(); };
  }, [ref]);
  return overlap;
}

export default function QRScannerScreen({ navigation }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const rootRef = useRef(null);
  const kbOverlap = useKeyboardOverlap(rootRef);
  const kbOpen = kbOverlap > 0;
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });

  async function handleBarCodeScanned({ data }) {
    if (scanned) return;
    setScanned(true);

    const espacioId = extractEspacioId(data);
    if (!espacioId) {
      setAlertConfig({
        visible: true,
        title: 'QR no reconocido',
        message: 'Este QR no es de un espacio Antológico.',
        buttons: [{ text: 'Escanear de nuevo', onPress: () => setScanned(false) }],
      });
      return;
    }

    navigation.replace('Espacio', { espacioId, nombre: '', autoFollow: true });
  }

  function handleManualSearch() {
    const input = manualInput.trim();
    if (!input) return;
    let espacioId = input;
    const extracted = extractEspacioId(input);
    if (extracted) espacioId = extracted;
    navigation.replace('Espacio', { espacioId, nombre: '', autoFollow: true });
  }

  if (!permission) {
    return (
      <View style={styles.container}>
        <AntologicoSpinner width={220} theme="light" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View ref={rootRef} style={{ flex: 1, backgroundColor: colors.surface0 }}>
      <ScrollView
        contentContainerStyle={[styles.permissionBox, { paddingBottom: spacing.xl + kbOverlap }]}
        keyboardShouldPersistTaps="handled"
      >
        <LogoAntologico theme="light" width={100} />
        <Text style={styles.permissionTitle}>Escanear QR</Text>
        <Text style={styles.permissionText}>
          Necesitamos acceso a tu cámara para escanear códigos QR de espacios.
        </Text>
        <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
          <Text style={styles.permissionBtnText}>Permitir cámara</Text>
        </TouchableOpacity>

        <View style={styles.manualSection}>
          <Text style={styles.orText}>— o pegá la URL del espacio —</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="Ej: antologico.app/p/mi-espacio"
              placeholderTextColor={colors.inkLight}
              value={manualInput}
              onChangeText={setManualInput}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              onSubmitEditing={handleManualSearch}
            />
          </View>
          {manualInput.trim().length > 0 && (
            <TouchableOpacity style={styles.manualGoBtn} onPress={handleManualSearch}>
              <Text style={styles.manualGoBtnText}>Ir al espacio</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
      </View>
    );
  }

  const manualSectionCamera = (
    <View style={styles.manualSectionCamera}>
      <Text style={styles.orTextCamera}>— o pegá la URL —</Text>
      <View style={styles.manualRowCamera}>
        <TextInput
          style={styles.manualInputCamera}
          placeholder="antologico.app/p/..."
          placeholderTextColor="rgba(255,255,255,0.35)"
          value={manualInput}
          onChangeText={setManualInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={handleManualSearch}
        />
      </View>
      {manualInput.trim().length > 0 && (
        <TouchableOpacity style={styles.manualGoBtnCamera} onPress={handleManualSearch}>
          <Text style={styles.manualGoBtnText}>Ir al espacio</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <>
    <View ref={rootRef} style={styles.cameraContainer}>
      <CameraView
        style={styles.camera}
        facing="back"
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      />

      {/* Overlay con el centro transparente. Con el teclado abierto se ocultan
          el visor y el texto, y el campo de URL queda justo encima del teclado.
          Los hijos condicionales conservan su lugar, así el TextInput no se
          vuelve a montar y no pierde el foco. */}
      <View
        style={[StyleSheet.absoluteFill, kbOpen && [styles.kbOverlay, { paddingBottom: kbOverlap + spacing.md }]]}
        pointerEvents="box-none"
      >
        {!kbOpen && <View style={styles.overlayBand} />}

        {!kbOpen && (
          <View style={styles.overlayMiddle}>
            <View style={styles.overlayBand} />
            <View style={{ width: SCAN_SIZE, height: SCAN_SIZE }}>
              <View style={[styles.corner, { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0 }]} />
              <View style={[styles.corner, { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0 }]} />
              <View style={[styles.corner, { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0 }]} />
              <View style={[styles.corner, { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0 }]} />
            </View>
            <View style={styles.overlayBand} />
          </View>
        )}

        <View style={kbOpen ? { alignItems: 'center' } : [styles.overlayBand, { alignItems: 'center', paddingTop: spacing.xl }]}>
          {!kbOpen && <Text style={styles.scanHint}>Apuntá al QR del espacio</Text>}
          {!kbOpen && scanned && (
            <TouchableOpacity style={styles.rescanBtn} onPress={() => setScanned(false)}>
              <Text style={styles.rescanBtnText}>Escanear de nuevo</Text>
            </TouchableOpacity>
          )}
          {manualSectionCamera}
        </View>
      </View>
    </View>
    <CustomAlert
      visible={alertConfig.visible}
      title={alertConfig.title}
      message={alertConfig.message}
      buttons={alertConfig.buttons}
      onClose={() => setAlertConfig(c => ({ ...c, visible: false }))}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: colors.surface0,
    alignItems: 'center', justifyContent: 'center',
  },
  cameraContainer: {
    flex: 1, backgroundColor: '#000',
  },
  camera: {
    flex: 1,
  },

  kbOverlay: {
    backgroundColor: 'rgba(0,0,0,0.82)',
    justifyContent: 'flex-end',
  },
  overlayBand: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  overlayMiddle: {
    flexDirection: 'row',
    height: SCAN_SIZE,
  },
  corner: {
    position: 'absolute', width: 28, height: 28,
    borderColor: colors.primary, borderWidth: 3,
  },
  scanHint: { color: '#fff', fontSize: 15, fontWeight: '500' },
  rescanBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingHorizontal: spacing.xl, paddingVertical: 10, marginTop: spacing.md,
  },
  rescanBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  permissionBox: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center',
    padding: spacing.xl, backgroundColor: colors.surface0,
  },
  permissionTitle: {
    fontSize: 20, fontWeight: '700', color: colors.ink,
    marginTop: spacing.lg, marginBottom: spacing.sm,
  },
  permissionText: {
    fontSize: 14, color: colors.inkMuted, textAlign: 'center',
    lineHeight: 20, marginBottom: spacing.xl, maxWidth: 300,
  },
  permissionBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingHorizontal: spacing.xl, paddingVertical: 12,
  },
  permissionBtnText: { color: colors.white, fontWeight: '600', fontSize: 15 },

  manualSection: {
    width: '100%', marginTop: spacing['2xl'],
    alignItems: 'center',
  },
  orText: {
    color: colors.inkLight, fontSize: 13, marginBottom: spacing.md,
  },
  manualRow: {
    width: '100%', paddingHorizontal: spacing.base,
  },
  manualInput: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12,
    fontSize: 14, color: colors.ink,
  },
  manualGoBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingHorizontal: spacing['2xl'], paddingVertical: 12,
    marginTop: spacing.md,
  },
  manualGoBtnText: { color: colors.white, fontWeight: '600', fontSize: 14 },

  manualSectionCamera: {
    width: '100%', alignItems: 'center',
    marginTop: spacing.lg,
  },
  orTextCamera: {
    color: 'rgba(255,255,255,0.45)', fontSize: 13, marginBottom: spacing.md,
  },
  manualRowCamera: {
    width: '100%', paddingHorizontal: spacing.xl,
  },
  manualInputCamera: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12,
    fontSize: 14, color: '#fff',
  },
  manualGoBtnCamera: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingHorizontal: spacing['2xl'], paddingVertical: 10,
    marginTop: spacing.md,
  },
});
