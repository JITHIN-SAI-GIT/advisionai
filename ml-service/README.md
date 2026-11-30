# AdVision ML Service

This is the Python microservice responsible for Machine Learning feature extraction, prediction, explainability, and evaluation metrics for AdVision AI.

## Architecture
- **FastAPI**: Serves the `POST /predict` and `GET /model-info` endpoints.
- **Feature Extraction**: Extracts vision (OpenCV - brightness, contrast, scene changes, etc.), text (regex/lexicon - readability, CTA, sentiment), and audio (heuristics) features.
- **Inference**: Uses feature-driven heuristic scoring (or trained models) to predict CTR, engagement, and conversion rates per platform.
- **Explainability**: Generates dynamic, evidence-based explanations driven by actual extracted features, ranking "what to fix" items by impact magnitude.
- **Evaluation Metrics**: Provides raw measured creative attributes (e.g. `brightness_mean`, `text_coverage_pct`) directly to the user.

## Phased Accuracy Roadmap

1. **Launch State (0 - 100 real samples)**
   - Models are bootstrapped using a principled feature-driven heuristic engine based on published ad effectiveness research (Meta, Google, TikTok best practices).
   - The `/model-info` endpoint tracks accuracy metrics.
   - API defaults to `confidence: Low` or `Medium` based on feature density.
   
2. **Growth State (100 - 1000 samples)**
   - The feedback loop is active. As users run ads and report back actual performance via `POST /api/analyze/:id/feedback`, we retrain the models using `data-collection/retrain.py` (which uses `sklearn` GradientBoostingRegressor).
   - Confidence levels begin to rise to `Medium`/`High` for specific platforms/categories where data density increases.

3. **Mature State (1000+ samples per platform)**
   - High correlation (R² ≈ 0.75 - 0.81) for predictions based on real ground-truth labels.
   - `confidence: High` is regularly returned for common ad formats.

## Setup
```bash
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## Testing
Run the regression test suite to ensure the pipeline properly differentiates creative outputs:
```bash
python -m pytest app/tests/test_differentiation.py -v
```
