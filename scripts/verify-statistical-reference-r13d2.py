"""Independent synthetic specialized references. SciPy/NumPy; no external data."""
import numpy as np
from scipy.stats import norm,chi2,t
e=np.array([.2,.5,.1]);se=np.array([.1,.2,.1]);w=1/se**2
m=np.average(e,weights=w);s=np.sqrt(1/w.sum());q=np.sum(w*(e-m)**2)
print("fixed effect",m,s,2*norm.sf(abs(m/s)),m-norm.ppf(.975)*s,m+norm.ppf(.975)*s,q,chi2.sf(q,2))
y=np.array([1,1,0,0]);p=np.array([.9,.8,.4,.6]);pred=p>=.5
tp=np.sum((y==1)&pred);tn=np.sum((y==0)&~pred);fp=np.sum((y==0)&pred);fn=np.sum((y==1)&~pred)
ece=sum(np.sum(np.minimum((p*10).astype(int),9)==i)/len(y)*abs(np.mean(p[np.minimum((p*10).astype(int),9)==i])-np.mean(y[np.minimum((p*10).astype(int),9)==i])) for i in np.unique(np.minimum((p*10).astype(int),9)))
print("binary holdout",tp,tn,fp,fn,(tp+tn)/len(y),tp/(tp+fp),tp/(tp+fn),tn/(tn+fp),2*tp/(2*tp+fp+fn),np.mean((p-y)**2),-np.mean(np.where(y==1,np.log(p),np.log1p(-p))),ece)
d=np.array([1.2,1.8,3.1])-np.array([1,2,3]);s=np.std(d,ddof=1)/np.sqrt(len(d))
print("generic scalar error",d.mean(),np.mean(abs(d)),np.sqrt(np.mean(d**2)),s,d.mean()-t.ppf(.975,2)*s,d.mean()+t.ppf(.975,2)*s)
a=np.array([[1,2,1],[2,3,2],[3,4,4],[4,5,5]])
print("alpha",3/2*(1-np.var(a,axis=0,ddof=1).sum()/np.var(a.sum(axis=1),ddof=1)))
