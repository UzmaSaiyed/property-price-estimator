"""Custom step used inside the saved model pipeline.

It lives in a .py file (not the notebook) so the saved model can be loaded anywhere.
"""
from sklearn.base import BaseEstimator, TransformerMixin


class RareLocalityGrouper(BaseEstimator, TransformerMixin):
    """Rename localities with fewer than `min_count` training listings to "other".

    Localities the model has never seen also become "other".
    """

    def __init__(self, min_count=10):
        self.min_count = min_count

    def fit(self, X, y=None):
        # Remember which localities are common in the training data.
        counts = X["locality"].value_counts()
        self.common_localities_ = list(counts[counts >= self.min_count].index)
        return self

    def transform(self, X):
        # Keep common localities, call everything else "other".
        is_common = X["locality"].isin(self.common_localities_)
        return X["locality"].where(is_common, "other").astype(object).to_frame()

    def get_feature_names_out(self, input_features=None):
        return ["locality"]
