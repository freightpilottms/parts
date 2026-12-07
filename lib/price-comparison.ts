export function priceComparison(average:unknown,asking:unknown){
 if(average==null||asking==null)return {tone:'',label:''};
 const value=Number(average),price=Number(asking);
 if(!Number.isFinite(value)||value<0||!Number.isFinite(price)||price<=0)return {tone:'',label:''};
 const difference=value-price,percent=difference/price*100;
 const magnitude=Math.abs(difference);
 const tone=magnitude<=price*.25+1e-8?'green':magnitude<=price*.5+1e-8?'orange':'red';
 return {tone,label:`${percent>0?'+':''}${percent.toLocaleString('bs-BA',{maximumFractionDigits:1})}% u odnosu na našu prodajnu cijenu`};
}
