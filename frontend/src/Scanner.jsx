import { useState } from 'react';
import { useZxing } from 'react-zxing';

export const BarcodeScanner = ({ onResult, onError }) => {
  const [result, setResult] = useState('');

  const { ref } = useZxing({
    onDecodeResult(result) {
      setResult(result.getText());
      // Kirim hasil scan ke App.jsx (Parent)
      onResult(result.getText());
    },
    onError(error) {
      if (onError) onError(error);
    },
  });

  return (
    <div style={{ position: 'relative', width: '100%', overflow: 'hidden', borderRadius: '12px', background: 'black' }}>
      {/* Jendela Kamera */}
      <video ref={ref} style={{ width: '100%', height: '200px', objectFit: 'cover' }} />
      
      {/* Garis Laser Merah (Efek Visual Biar Keren) */}
      <div style={{
          position: 'absolute',
          top: '50%',
          left: '10%',
          right: '10%',
          height: '2px',
          background: 'red',
          boxShadow: '0 0 4px red',
          zIndex: 10
      }}></div>
      
      <p style={{ textAlign: 'center', color: 'white', fontSize: '10px', marginTop: '-25px', position: 'relative', zIndex: 11 }}>
        Arahkan Barcode ke Kamera
      </p>
    </div>
  );
};