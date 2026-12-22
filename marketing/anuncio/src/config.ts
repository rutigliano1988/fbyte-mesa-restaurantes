// Textos, colores y tiempos en un solo sitio: cambiar una frase es cambiar una línea.
export const FPS = 60;
export const TOTAL = 1800;
export const C = {
  ink: '#0a1330', navy: '#17317f', orange: '#ff7a1a', orangeDark: '#e8650a', peach: '#ffc48a', peachSoft: '#ffe9d6',
  paper: '#f8f5ef', muted: '#3a4157', accent: '#B4442B', green: '#1f8a4c', line: '#d4d4d4',
};
export const S = {
  hook: [0, 180], book: [180, 720], menu: [720, 1080], web: [1080, 1320], panel: [1320, 1560], end: [1560, 1800],
} as const;
export const T = {
  hookA1: ['Sábado, 21:30.'], hookA2: ['Nadie puede coger', 'el teléfono.'],
  hookB1: ['7 llamadas perdidas.'], hookB2: ['¿Cuántas eran', 'reservas?'],
  book: ['Reservan solos.'],
  menu1: ['Cambias un precio.'], menu2: ['El QR sigue valiendo.'],
  web: ['Tu web, incluida.'],
  panel1: ['Todo en un panel.'], panel2: ['Sin comisiones por reserva.'],
  end: ['Que te reserven', 'sin soltar', 'la bandeja.'],
  cta: 'Prueba la demo', url: 'mesa.fbytesolutions.com/demo',
  tagBook: 'Reservas online', tagMenu: 'Carta con QR', tagWeb: 'Tu web', tagPanel: 'Mesa',
};
