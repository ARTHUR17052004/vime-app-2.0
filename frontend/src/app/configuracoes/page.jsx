/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useCallback, useEffect, useState } from "react";

import MainLayout from "../components/layout/MainLayout";

import FadeIn from "../components/ui/FadeIn";

import ConfiguracoesHeader from "../components/configuracoes/ConfiguracoesHeader";
import SyntPromoCard from "../components/configuracoes/SyntPromoCard";
import ConfiguracoesStats from "../components/configuracoes/ConfiguracoesStats";
import PainelRapido from "../components/configuracoes/PainelRapido";

import EmpresaCard from "../components/configuracoes/EmpresaCard";
import LogoCard from "../components/configuracoes/LogoCard";
import TemaCard from "../components/configuracoes/TemaCard";
import PersonalizacaoCard from "../components/configuracoes/PersonalizacaoCard";

import SistemaCard from "../components/configuracoes/SistemaCard";
import EnergiaCard from "../components/configuracoes/EnergiaCard";
import IntegracoesCard from "../components/configuracoes/IntegracoesCard";
import SMTPCard from "../components/configuracoes/SMTPCard";
import BancoDadosCard from "../components/configuracoes/BancoDadosCard";
import BackupCard from "../components/configuracoes/BackupCard";
import SegurancaCard from "../components/configuracoes/SegurancaCard";
import LicencaCard from "../components/configuracoes/LicencaCard";
import HistoricoCard from "../components/configuracoes/HistoricoCard";
import SemPermissao from "../components/ui/SemPermissao";

import { ConfiguracaoService } from "@/services/configuracao.service";
import { usePermissao } from "../../hooks/usePermissao";

const PADRAO = {
  empresa: "VIME APP 2.0",
  cnpj: "",
  telefone: "",
  email: "",
  endereco: "",
  cidade: "",
  uf: "",
  cep: "",
  logo: "",
  tema: "claro",
  corPrimaria: "#10B981",
  corSecundaria: "#1E293B",
  nomeSistema: "",
  nomeEmpresa: "",
  textoLogin: "",
  textoRodape: "",
  mensagemBoasVindas: "",
  smtpHost: "",
  smtpPorta: "",
  smtpUsuario: "",
  smtpSenha: "",
  asaasToken: "",
  clicksignToken: "",
  whatsappToken: "",
  whatsappNumero: "",
  manutencaoAtiva: false,
  manutencaoMensagem: "",
  precoKwhExcedente: "",
};

// Campos de segredo (mesma lista do backend, ver configuracaoController.js
// semSegredos) -- pra usuário restrito a locador o GET já vem sem eles, e
// "dados" cai pro vazio do PADRAO acima. Sem o filtro abaixo, salvar
// QUALQUER cartão desta tela (Empresa, Tema, SMTP...) reenviaria esse
// vazio e apagaria o token/senha de verdade no banco -- bug real
// encontrado em 30/11/2026 (clicksignToken zerado matou o envio de
// contrato pra assinatura, caiu tudo em modo mock sem ninguém notar).
const CAMPOS_SEGREDO = ["smtpSenha", "asaasToken", "clicksignToken", "whatsappToken"];

export default function ConfiguracoesPage() {
  const podeVisualizar = usePermissao("configuracoes.visualizar");
  const podeEditar = usePermissao("configuracoes.editar");

  const [dados, setDados] = useState(PADRAO);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {

    try {

      setCarregando(true);

      const resposta = await ConfiguracaoService.listar();

      const lista = Array.isArray(resposta)
        ? resposta
        : resposta.data || [];

      if (lista.length > 0) {
        setDados({ ...PADRAO, ...lista[0] });
      }

    } catch (err) {

      console.error("Erro ao carregar configurações:", err);

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    carregar();

  }, [carregar]);

  function alterar(campo, valor) {
    setDados((old) => ({
      ...old,
      [campo]: valor,
    }));
  }

  async function salvar() {

    setSalvando(true);

    try {

      const payload = {
        ...dados,
        smtpPorta: dados.smtpPorta ? Number(dados.smtpPorta) : null,
        precoKwhExcedente: dados.precoKwhExcedente === "" ? 0 : Number(dados.precoKwhExcedente),
      };

      delete payload.id;
      delete payload.createdAt;
      delete payload.updatedAt;

      CAMPOS_SEGREDO.forEach((campo) => {
        if (!payload[campo]) delete payload[campo];
      });

      if (dados.id) {
        await ConfiguracaoService.atualizar(dados.id, payload);
      } else {
        const resposta = await ConfiguracaoService.criar(payload);
        const criada = resposta.data || resposta;
        setDados((old) => ({ ...old, id: criada.id }));
      }

      alert("Configurações salvas com sucesso.");

    } catch (err) {

      alert(
        err.message ||
        "Erro ao salvar configurações."
      );

    } finally {

      setSalvando(false);

    }

  }

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  if (carregando) {
    return (
      <MainLayout>
        <div className="py-32 text-center text-[var(--text-subtle)]">
          Carregando configurações...
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Propaganda da desenvolvedora */}
        <FadeIn delay={0}>
          <SyntPromoCard />
        </FadeIn>

        {/* Cabeçalho */}
        <FadeIn delay={0.05}>
          <ConfiguracoesHeader />
        </FadeIn>

        {/* Dashboard */}
        <FadeIn delay={0.10}>
          <ConfiguracoesStats />
        </FadeIn>

        {/* Conteúdo */}
        <FadeIn delay={0.20}>
          <div className="grid gap-6 xl:grid-cols-3">
            {/* Coluna Principal */}
            <div className="space-y-6 xl:col-span-2">
              <EmpresaCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <LogoCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <TemaCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <PersonalizacaoCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <SistemaCard />

              <EnergiaCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <IntegracoesCard
                dados={dados}
              />

              <SMTPCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <BancoDadosCard />

              <BackupCard />

              <SegurancaCard
                dados={dados}
                onChange={alterar}
                onSalvar={salvar}
                salvando={salvando}
                podeEditar={podeEditar}
              />

              <LicencaCard />

              <HistoricoCard />
            </div>

            {/* Coluna Lateral */}
            <div>
              <div className="sticky top-24">
                <PainelRapido />
              </div>
            </div>
          </div>
        </FadeIn>
      </div>
    </MainLayout>
  );
}