# Guia para Criação de Diagrama UML (CEOLIN)

Este documento serve como guia para modelagem UML (Diagrama de Classes) das entidades e relacionamentos utilizados no aplicativo **CEOLIN Mobilidade Urbana**, refletindo a estrutura de `src/database/banco.json` e das coleções PocketBase associadas (`pocketbase_schema.json`).

---

## 1. Diagrama de Classes

### Entidades (Classes)

1. **User**: Representa todos os perfis de usuários da plataforma.
2. **Ride**: Representa uma corrida, desde a solicitação até a finalização ou cancelamento.
3. **Chat**: Representa uma conversa entre dois ou mais usuários.
4. **Message**: Representa uma mensagem dentro de um chat.
5. **DriverDocument**: Armazena os documentos enviados por um motorista.
6. **DriverStatusLog**: Registra o histórico de mudanças de status de um motorista (coleção `driver_status_logs` no PocketBase).
7. **InstitutionalInfo**: Armazena os dados institucionais da empresa exibidos na plataforma.

---

### Atributos e Relacionamentos

#### **Classe: User**
Representa um usuário (`Passageiro`, `Motorista`, `Admin` ou `Atendente`).

**Atributos:**
- `id`: String (PK)
- `collectionId`: String (Opcional, compatibilidade PocketBase)
- `collectionName`: String (Opcional, compatibilidade PocketBase)
- `name`: String
- `email`: String
- `avatar`: String (Caminho estático ou Data URI Base64)
- `phone`: String
- `role`: Array de Strings ou String (`"Passageiro"`, `"Motorista"`, `"Admin"`, `"Atendente"`)
- `driver_status`: String (`"online"`, `"offline"`, `"urban-trip"`, `"rural-trip"`)
- `driver_vehicle_model`: String
- `driver_vehicle_plate`: String
- `driver_cnpj`: String
- `driver_pix_key`: String
- `driver_fare_type`: String (`"fixed"`, `"km"`)
- `driver_fixed_rate`: Number
- `driver_km_rate`: Number
- `driver_accepts_rural`: Boolean
- `disabled`: Boolean
- `password_placeholder`: String (Apenas para prototipagem em `banco.json`)
- `created`: DateTime (String ISO)
- `updated`: DateTime (String ISO)

---

#### **Classe: Ride**
Representa uma única corrida.

**Atributos:**
- `id`: String (PK)
- `origin_address`: String
- `destination_address`: String
- `status`: String (`"requested"`, `"accepted"`, `"in_progress"`, `"completed"`, `"canceled"`)
- `fare`: Number
- `is_negotiated`: Boolean
- `started_by`: String (`"passenger"`, `"driver"`)
- `passenger_anonymous_name`: String (Opcional)
- `scheduled_for`: DateTime (String ISO, Opcional)
- `created`: DateTime (String ISO)
- `updated`: DateTime (String ISO)

**Relacionamentos:**
- **(passenger)** `1` Ride ------ `0..1` **User** (identificado por `passenger: id | null`)
- **(driver)** `1` Ride ------ `1` **User** (identificado por `driver: id`)

---

#### **Classe: Chat**
Representa uma conversa.

**Atributos:**
- `id`: String (PK)
- `last_message`: String
- `updated`: DateTime (String ISO)

**Relacionamentos:**
- **(participants)** `1` Chat ------ `2..*` **User** (via array de IDs)
- `1` Chat ------ `0..1` **Ride** (via `ride: id`)

---

#### **Classe: Message**
Representa uma mensagem.

**Atributos:**
- `id`: String (PK)
- `text`: String
- `created`: DateTime (String ISO)

**Relacionamentos:**
- `*` Message ------ `1` **Chat** (via `chat: id`)
- **(sender)** `*` Message ------ `1` **User** (via `sender: id`)

---

#### **Classe: DriverDocument**
Documentos do motorista.

**Atributos:**
- `id`: String (PK)
- `document_type`: String (`"CNH"`, `"CRLV"`, `"VEHICLE_PHOTO"`)
- `file`: String (Data URI / arquivo)
- `is_verified`: Boolean

**Relacionamentos:**
- **(driver)** `*` DriverDocument ------ `1` **User** (via `driver: id`)

---

#### **Classe: DriverStatusLog**
Histórico de alterações de status do motorista (utilizado por `DriverStatusLogModal`).

**Atributos:**
- `id`: String (PK)
- `status`: String (`"online"`, `"offline"`, `"urban-trip"`, `"rural-trip"`)
- `created`: DateTime (String ISO)

**Relacionamentos:**
- **(driver)** `*` DriverStatusLog ------ `1` **User** (via `driver: id`)

---

#### **Classe: InstitutionalInfo**
Registro único de dados institucionais em `banco.json`.

**Atributos:**
- `company_name`: String
- `cnpj`: String
- `support_contact`: String
- `address`: String

---

## 2. Resumo Visual dos Relacionamentos

- `User` --1-- tem --0..*-- `Ride`s (como Passageiro)
- `User` --1-- tem --0..*-- `Ride`s (como Motorista)
- `User` --*-- participa de --0..*-- `Chat`s
- `User` --1-- envia --0..*-- `Message`s
- `User` (Motorista) --1-- tem --0..*-- `DriverDocument`s
- `User` (Motorista) --1-- gera --0..*-- `DriverStatusLog`s
- `Ride` --1-- pode ter --0..1-- `Chat`
- `Chat` --1-- contém --0..*-- `Message`s
