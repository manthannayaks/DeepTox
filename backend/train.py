# ─── DeepTox Model Training Script ──────────────────────────────────────────
# Run from the /backend directory:  python train.py
# ────────────────────────────────────────────────────────────────────────────

import os
import pandas as pd
import numpy as np
import joblib
from rdkit import Chem
from rdkit.Chem import rdFingerprintGenerator
from sklearn.ensemble import RandomForestClassifier
from sklearn.multioutput import MultiOutputClassifier

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, '..', 'data', 'tox21.csv')
MODEL_OUT = os.path.join(BASE_DIR, 'tox21_model.joblib')

def main():
    print("Loading tox21.csv data...")
    if not os.path.exists(DATA_FILE):
        print(f"Error: Data file {DATA_FILE} not found.")
        return
        
    df = pd.read_csv(DATA_FILE)
    
    print("Generating Morgan fingerprints (this may take a minute)...")
    mfpgen = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=2048)
    
    def smiles_to_fp(smiles):
        try:
            mol = Chem.MolFromSmiles(str(smiles))
            if mol:
                return mfpgen.GetFingerprintAsNumPy(mol)
        except Exception:
            pass
        return None

    df['fp'] = df['smiles'].apply(smiles_to_fp)
    df = df.dropna(subset=['fp'])
    
    X = np.stack(df['fp'].values)
    
    # We must exclude 'smiles' and 'mol_id' to get pure targets
    target_cols = [c for c in df.columns if c not in ['smiles', 'mol_id', 'fp']]
    # These will be the 12 targets perfectly ordered to match app.py MODEL_TARGETS
    # ['NR-AR', 'NR-AR-LBD', 'NR-AhR', 'NR-Aromatase', 'NR-ER', 'NR-ER-LBD', 'NR-PPAR-gamma', 'SR-ARE', 'SR-ATAD5', 'SR-HSE', 'SR-MMP', 'SR-p53']
    
    y = df[target_cols].fillna(0).astype(int)
    
    print(f"Prepared {len(X)} valid records.")
    print("Training Multi-output Random Forest Classifier (n_estimators=100)...")
    rf = RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)
    model = MultiOutputClassifier(rf)
    model.fit(X, y)
    
    print("Saving trained model to joblib...")
    joblib.dump(model, MODEL_OUT)
    print(f"Model saved successfully to {MODEL_OUT}")

if __name__ == '__main__':
    main()
