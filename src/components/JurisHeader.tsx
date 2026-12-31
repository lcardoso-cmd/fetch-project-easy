import { PublicHeader } from "./PublicHeader";
import { useTheme } from "@/hooks/use-theme";

export function JurisHeader({user,inviteAction,login=false}:{user:boolean;inviteAction?:()=>void;login?:boolean}){
  const {setTheme}=useTheme();
  const prefix=login?"/":"";
  const sections = [
    {label:"Demonstração",note:"Faça perguntas sobre um processo de exemplo",href:prefix+"#demo"},
    {label:"Como funciona",note:"Respostas com referência aos autos",href:prefix+"#rag"},
    {label:"Análise do caso",note:"Da pergunta à conferência das fontes",href:prefix+"#caso"},
    {label:"Escritório",note:"Explore a plataforma e a rotina da equipe",href:prefix+"#plataforma"},
  ];
  const management={label:"Gestão",href:prefix+"#gestao"};
  const faq={label:"Dúvidas",href:prefix+"#duvidas"};
  const invite={label:"Solicitar convite",...(inviteAction?{run:inviteAction}:{href:"/#convite"})};
  return (
      <PublicHeader brand="JurisMind AI" logo="/brand/jm13/jurismind-ai-logo-escuro.svg"
        storage="jurismind-theme" onTheme={setTheme}
        home={{label:"JurisMind AI — início",href:prefix+"#inicio"}}
        access={login?{label:"Voltar",href:"/"}:user?{label:"Painel",href:"/painel"}:{label:"Entrar",href:"/entrar"}}
        desktop={[sections[0],{label:"Recursos",items:sections.slice(1)},management,faq,...(user?[]:[invite])]}
        heading="JurisMind AI" mobile={sections} highlight={user?management:invite}
        secondary={[...(user?[]:[management]),faq,{label:"Guia",href:"/guia/automatizar-peticoes-juridicas-ia"},{label:"A B2B",href:"https://www.b2bconsulting.com.br/"}]} />
  );
}
