import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyTextScale, getSavedTextScale } from './utils/displayScale';

applyTextScale(getSavedTextScale());

createRoot(document.getElementById('root')!).render(<App />);
