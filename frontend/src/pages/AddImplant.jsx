import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function AddImplant() {
  const navigate = useNavigate();

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Enregistrer une pose d'implant" />
      
      <button className="btn-back" onClick={() => navigate(-1)}>
          <i className="fa-solid fa-arrow-left"></i> Retour
      </button>

      <div className="form-container">
        <form onSubmit={(e) => e.preventDefault()}>
            <div className="form-grid">
                
                <div className="form-group">
                    <label>Patient concerné</label>
                    <select className="form-input">
                        <option value="">Sélectionner un patient...</option>
                        <option value="1">Dupont Jean</option>
                        <option value="2">Martin Sophie</option>
                    </select>
                </div>

                <div className="form-group">
                    <label>Dent (Numérotation ISO/Palmer)</label>
                    <input type="text" className="form-input" placeholder="Ex: 46" />
                </div>

                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                    <label>Code EAN14 / Référence de l'implant</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <input type="text" className="form-input" style={{ flex: 1 }} placeholder="Cliquez sur le scan ou saisissez manuellement..." />
                        <button type="button" className="btn-primary" style={{ width: 'auto', backgroundColor: '#334155' }}>
                            <i className="fa-solid fa-barcode"></i> Scanner
                        </button>
                    </div>
                </div>

                <div className="form-group">
                    <label>Numéro de Lot (Batch)</label>
                    <input type="text" className="form-input" placeholder="Ex: LOT-98765" />
                </div>

                <div className="form-group">
                    <label>Date de pose</label>
                    <input type="date" className="form-input" />
                </div>
            </div>
            
            <button type="submit" className="btn-primary" style={{ marginTop: '15px' }}>
                <i className="fa-solid fa-link" style={{ marginRight: '8px' }}></i>
                Lier l'implant au dossier
            </button>
        </form>
      </div>
    </div>
  );
}