"""Independent synthetic Bernoulli score equation and Hessian; SciPy/NumPy."""
import numpy as np
from scipy.optimize import root
from scipy.special import expit
from scipy.stats import norm
x=np.arange(8.)
y=np.array([0,0,1,0,1,1,0,1])
X=np.column_stack([np.ones(8),x])
score=lambda b:X.T@(expit(X@b)-y)
hessian=lambda b:X.T@((expit(X@b)*expit(-X@b))[:,None]*X)
r=root(score,[-1.5,.43],jac=hessian,tol=1e-12)
assert r.success and np.max(abs(score(r.x)))<1e-12
b=r.x; se=np.sqrt(np.diag(np.linalg.inv(hessian(b))));z=b/se
print("coefficients",b,"SE",se,"z",z,"p",2*norm.sf(abs(z)),"OR",np.exp(b),"CI",b-norm.ppf(.975)*se,b+norm.ppf(.975)*se)
