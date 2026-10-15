import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'id.shipme.app',
  appName: 'Ship Me',
  webDir: 'dist',
  backgroundColor: '#0b63ce',
  server: {
    // Serve the bundled app from http://localhost so it can reach a plain-HTTP dev API
    // (http://10.0.2.2:4000 from the emulator) without mixed-content blocking. Release builds
    // still only allow HTTPS APIs — see android/app/src/main/res/xml/network_security_config.xml.
    androidScheme: 'http'
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover'
    }
  }
}

export default config
