# Loglem

[English](README.md) | [Italiano](README.it.md) | [Français](README.fr.md) | [Español](README.es.md) | [Português](README.pt.md) | [Deutsch](README.de.md)

**Um só lugar para os logs do seu servidor: onde estão, quanto espaço ocupam e por quanto tempo ficam.**

O Loglem lê os seus logs, copia-os para um arquivo onde se pode pesquisar e apaga as cópias quando passa o tempo que escolheu. Usa uma página web ou um menu no terminal. Sem ficheiros de configuração.

> **Estado: em desenvolvimento (beta).** Funciona e está testado no macOS. No Linux foi testado com journald, Podman, logrotate, Caddy e o serviço systemd. As versões são publicadas automaticamente e são experimentais. Veja os [limites](docs/pt/limitations.md).
>
> - **Antes de o usar.** Recomenda-se experimentá-lo primeiro numa máquina de teste e fazer uma cópia de segurança.
> - **Apagar ficheiros.** Ativá-lo é irreversível. Como o Loglem ainda está em fase de teste, recomenda-se experimentar as funções numa máquina de teste, ou ponderar bem antes de ativar o apagamento.
> - **Sem garantia.** Software livre com licença MIT, fornecido «tal como está», sem garantias de qualquer tipo. Quem o usa fá-lo por sua conta e risco: os autores não respondem por perdas de dados nem por danos.
> - **Não é aconselhamento jurídico.** As ferramentas para dados pessoais ajudam, mas não tornam ninguém conforme com as regras e baseiam-se no que está divulgado na internet. As escolhas ficam sempre a cargo de quem o usa.

## Índice

- [Porquê o Loglem](#porquê-o-loglem)
- [O que lê](#o-que-lê)
- [Limpeza segura dos ficheiros originais](#limpeza-segura-dos-ficheiros-originais)
- [Começar](#começar)
- [Instalação](#instalação)
- [Documentação](#documentação)
- [Licença](#licença)

## Porquê o Loglem

Os logs acumulam-se em muitos sítios. Ninguém se lembra de onde estão, de que tamanho são ou quando apagá-los.

- **Vê tudo.** Uma lista: cada fonte, onde está, o tamanho, o estado.
- **Escolhe por quanto tempo.** 28 dias, 6 meses, 2 anos, por fonte. As cópias antigas desaparecem sozinhas.
- **Pode pesquisar.** Texto, datas, IP, caminho, código de resposta. Mesmo depois de o ficheiro ser rodado ou o contentor removido. As linhas novas aparecem em direto.
- **Fica pequeno.** Um programa de cerca de 4 MB. Cerca de 5 MB de RAM (medidos em Linux). O arquivo ocupa cerca de um décimo dos logs originais. Sem servidor de base de dados, sem conta, sem nuvem. Os logs ficam na sua máquina. [Medições (em inglês)](docs/performance.md).
- **É seguro por defeito.** Os ficheiros originais só são lidos. Apagá-los é opcional e verificado (veja abaixo).
- **É simples.** Uma página web, um menu de terminal que funciona por SSH e comandos para scripts.
- **Mostra o que correu mal.** Uma fonte parada, uma falha nos logs, um disco cheio: vê-o, e o `loglem check` avisa o seu monitor.
- **Ajuda com os dados pessoais.** Mascare IPs, apague ou exporte as linhas de uma pessoa, veja quem consultou os logs. Veja [privacidade](docs/pt/privacy.md).

## O que lê

| Fonte | Notas |
|---|---|
| Pastas e ficheiros de texto `.log` | Também ficheiros rodados, também `.gz` (o histórico é importado uma vez, nunca duplicado). |
| Servidores web, bases de dados, correio, SSH, cron… | Reconhecidos pelas suas receitas em `src/recipes/`: Nginx, Apache, Caddy, Traefik, HAProxy, PostgreSQL, MySQL e outros. Adicionar um é um só ficheiro. |
| Podman, Docker | Um contentor, ou pelo nome através do journal. |
| Kubernetes | Um pod, ou todos os pods de uma aplicação. |
| Journal do Linux | Tudo, ou alguns serviços, programas ou níveis de gravidade. |

## Limpeza segura dos ficheiros originais

Desligada por defeito. Se a ativar para uma fonte, o Loglem apaga um ficheiro terminado só depois desta verificação:

1. **Copia** o ficheiro para o seu arquivo.
2. **Compara a cópia com o original, byte a byte.** Se faltar uma linha, tiver expirado ou tiver mudado, pára.
3. Espera que ninguém tenha modificado o ficheiro durante **24 horas**.
4. Só então apaga o original.

O ficheiro em que um programa ainda escreve nunca é tocado. Se um passo falhar, o original fica onde está. Vale para os ficheiros rodados de qualquer programa e para pastas de ficheiros terminados.

## Começar

Depois da [instalação](#instalação):

```sh
loglem                                  # menu no terminal
loglem discover                         # procura os logs na configuração dos programas conhecidos
loglem source add-folder --name web --path /srv/example/logs --days 28
loglem collect
loglem search --source web --text '/login' --from 2026-11-01
loglem web                              # lê e abre a página web (mostra o endereço)
```

Para continuar depois de fechar o terminal (Linux: systemd, macOS: launchd):

```sh
loglem service install --start
```

O menu e a página web estão em italiano. Mais em [Usar o Loglem](docs/pt/usage.md).

## Instalação

> **Software em beta.** O Loglem é fornecido «como está», sem garantia de qualquer tipo. Usa-o por sua conta e risco: os autores não assumem qualquer responsabilidade por perda de dados ou danos. Experimente primeiro numa máquina de teste e faça uma cópia de segurança.

Descarregue o ficheiro do seu sistema no separador **Releases**. A cada alteração é publicada uma versão nova automaticamente, por isso a mais recente está no topo.

| Sistema | Ficheiro |
|---|---|
| Windows 10/11, 64 bits | `Loglem-Setup-<versão>-x64.exe` (instalador clássico) |
| Debian, Ubuntu e derivadas | `loglem_<versão>_amd64.deb` ou `loglem_<versão>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE e derivadas | `loglem-<versão>-1.x86_64.rpm` ou `loglem-<versão>-1.aarch64.rpm` |
| Outros Linux | `loglem-<versão>-x86_64-unknown-linux-gnu.tar.gz` ou `…-aarch64-unknown-linux-gnu.tar.gz` |
| macOS | Sem descarga: [compile-o no seu Mac](#macos-compile-o-no-seu-mac) |

Os pacotes Linux precisam de glibc 2.34 ou superior (Debian 12, Ubuntu 22.04, RHEL 9 ou mais recentes). As atualizações, os carimbos temporais e `loglem tail --server` usam o comando `curl` do sistema.

**Debian, Ubuntu, Fedora, RHEL.**

```sh
sudo apt install ./loglem_<versão>_amd64.deb       # Debian, Ubuntu
sudo dnf install ./loglem-<versão>-1.x86_64.rpm    # Fedora, RHEL, Rocky
```

**Outros Linux.** Extraia o `.tar.gz` e execute `sh install.sh`. Tudo fica em `~/Loglem`: o programa e uma pasta `data/`. O instalador não inicia nenhum serviço.

**Windows.** Execute o instalador e siga o assistente. Pode adicionar `loglem` ao `PATH` e cria entradas no menu Iniciar. O instalador não está assinado com um certificado pago, por isso o Windows SmartScreen pode mostrar «O Windows protegeu o seu PC»: escolha **Mais informações** e depois **Executar mesmo assim**. O comando de serviço existe só no Linux e no macOS; no Windows use `loglem serve`.

**Verificar a descarga (opcional).** `SHA256SUMS` lista a impressão digital de cada ficheiro. Se a versão tiver `SHA256SUMS.sig`, verifique-o com a chave pública do editor (`release-public.pem`), obtida por um canal independente:

```sh
sha256sum --check --ignore-missing SHA256SUMS
openssl pkeyutl -verify -pubin -inkey release-public.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

### macOS: compile-o no seu Mac

Não há um pacote de macOS já pronto. A Apple só deixa um programa descarregado arrancar sem avisos se o programador o assinar e o notarizar com uma conta Apple Developer paga, e o Loglem é um projeto livre que não tem uma. Um programa que compila no seu próprio Mac não é bloqueado.

Precisa das ferramentas de linha de comandos do Xcode, do Rust e do Git (cerca de 10 minutos da primeira vez):

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
git clone https://github.com/danielegithub/Loglem.git
cd Loglem
cargo build --release
sudo install -m 755 target/release/loglem /usr/local/bin/loglem
loglem self-check
```

Depois execute `loglem`. Para continuar a funcionar depois de fechar o terminal use `loglem service install --start` (launchd). Para atualizar, execute `git pull` e de novo os três últimos comandos. Para o compilar para outros sistemas, veja [CONTRIBUTING.md](CONTRIBUTING.md).

**Num contentor.** Construa-o com `podman build -t loglem -f Containerfile .` e execute-o montando uma pasta de logs. Veja [Usar o Loglem](docs/pt/usage.md#11-num-contentor).

## Documentação

[English](docs/usage.md) | [Italiano](docs/it/usage.md) | [Français](docs/fr/usage.md) | [Español](docs/es/usage.md) | [Português](docs/pt/usage.md) | [Deutsch](docs/de/usage.md)

| Página | O que tem |
|---|---|
| [Usar o Loglem](docs/pt/usage.md) | Poucos passos para tudo |
| [Comandos](docs/pt/cli.md) | Todos os comandos |
| [Dados pessoais e modo prova](docs/pt/privacy.md) | Ferramentas RGPD, apagar, exportar, registo de acessos, dias selados |
| [Se o Loglem parar](docs/pt/stopping.md) | O que perde e o que o Loglem faz |
| [Limites](docs/pt/limitations.md) | O que não faz ou não promete |

## Licença

[MIT](LICENSE). O texto completo da exclusão de garantia está no ficheiro LICENSE.
