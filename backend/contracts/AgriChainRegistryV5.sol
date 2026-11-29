// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @notice Agricultural record registry. Records are attestations, not proof of physical truth.
/// @dev No payments or proxy upgrades. Imports read only from the deployment-time source registry. CIDs are public references.
contract AgriChainRegistryV5 is AccessControlDefaultAdminRules {
    bytes32 public constant SUPPLIER_ROLE = keccak256("SUPPLIER_ROLE");
    bytes32 public constant FARMER_ROLE = keccak256("FARMER_ROLE");
    bytes32 public constant CERTIFIER_ROLE = keccak256("CERTIFIER_ROLE");
    bytes32 public constant TRANSPORTER_ROLE = keccak256("TRANSPORTER_ROLE");
    bytes32 public constant RETAILER_ROLE = keccak256("RETAILER_ROLE");
    bytes32 public constant PACKAGER_ROLE = keccak256("PACKAGER_ROLE");
    
    
    uint256 private constant MAX_INPUTS = 20;
    uint256 private constant MAX_REFERENCE_BYTES = 200;

    enum Unit { Gram, Millilitre, Count }
    enum Compliance { Pending, Compliant, NonCompliant }
    enum Decision { ChangesRequested, Approved }
    enum CertificateType { Organic, QualityAssurance, OriginVerification }
    enum Custody { Registered, InTransit, Delivered, Received }

    struct Stakeholder { string profileCID; uint64 registeredAt; bool exists; }
    struct InputRecord {
        uint256 id;
        address supplier;
        address farmer;
        uint256 quantity;
        Unit unit;
        Compliance compliance;
        string metadataCID;
        uint64 createdAt;
    }
    struct Batch {
        uint256 id;
        address farmer;
        uint256[] inputIds;
        uint256 weightGrams;
        uint64 harvestTime;
        string metadataCID;
        address transporter;
        address retailer;
        Custody custody;
        uint256 latestReviewId;
        uint256 currentCertificateId;
        uint256 checkpointCount;
        uint64 createdAt;
    }
    struct Review {
        uint256 id;
        uint256 batchId;
        address certifier;
        Decision decision;
        bool originChecked;
        bool inputsChecked;
        string assessmentCID;
        uint64 createdAt;
    }
    struct Certificate {
        uint256 id;
        uint256 batchId;
        uint256 reviewId;
        address issuer;
        CertificateType certificateType;
        string evidenceCID;
        uint64 expiresAt;
        uint64 createdAt;
        bool revoked;
        string revocationReasonCID;
    }
    struct Conditions { int16 temperatureCentiC; uint16 humidityBasisPoints; }
    struct Receipt { uint256 batchId; address retailer; string outletCID; uint64 receivedAt; }

    enum Product { Coffee, Honey, Dates }
    enum Assurance { Standard, Controlled }
    struct ProductDetails { Product category; Unit unit; uint256 quantity; Assurance assurance; string productionEvidenceCID; }
    struct Package { uint256 id; uint256 quantity; string seal; }
    struct Packing {
        address certifier; address packager; address packedBy;
        bool received; bool packed; bool released; bool collectionChecked; bool receiptChecked;
        bool onHold; bool cancelled; uint256 reviewId;
        string facilityCID; string evidenceCID; string issueCID; string resolutionCID;
    }
    mapping(uint256 => ProductDetails) private _products;
    mapping(uint256 => Packing) private _packing;
    mapping(uint256 => Package[]) private _packages;
    mapping(bytes32 => bool) private _usedSeals;
    uint256 public nextPackageId = 1;
    error UseProductWorkflow(); error PackingLocked(); error NotIndependent(); error FacilityReceiptRequired();
    error PackingIncomplete(); error PackageMismatch(); error DuplicateSeal(); error OnHold(); error InvalidSeal();
    event ProductRegistered(uint256 indexed batchId, Product category, Unit unit, uint256 quantity, Assurance assurance);
    event PackagerAssigned(uint256 indexed batchId, address indexed certifier, address indexed packager);
    event FacilityReceived(uint256 indexed batchId, address indexed packager, string evidenceCID);
    event BatchPacked(uint256 indexed batchId, address indexed packedBy, uint256 packageCount, string evidenceCID);
    event PackingReleased(uint256 indexed batchId, address indexed packedBy);
    event PackagesChecked(uint256 indexed batchId, address indexed checker, bool retail);
    event DiscrepancyReported(uint256 indexed batchId, address indexed reporter, string evidenceCID);
    event DiscrepancyResolved(uint256 indexed batchId, address indexed certifier, bool cancelled, string evidenceCID);

    function registerProductBatch(Product category, Unit unit, uint256 quantity, uint64 harvestTime,
        uint256[] calldata inputIds, Assurance assurance, string calldata metadataCID, string calldata productionEvidenceCID)
        external onlyRole(FARMER_ROLE) returns (uint256 id)
    {
        if (inputIds.length > MAX_INPUTS) revert InvalidInputCount();
        if (quantity == 0) revert InvalidQuantity();
        if (unit == Unit.Millilitre && category != Product.Honey) revert InvalidQuantity();
        if (harvestTime == 0 || harvestTime > block.timestamp) revert InvalidHarvest();
        _reference(metadataCID);
        // Producers such as beekeepers need not invent a supplier input. Their
        // production evidence is still mandatory and reviewed by the certifier.
        _reference(productionEvidenceCID);
        for (uint256 i; i < inputIds.length; ++i) {
            if (_input(inputIds[i]).farmer != msg.sender) revert WrongInputFarmer(inputIds[i]);
            for (uint256 j; j < i; ++j) if (inputIds[j] == inputIds[i]) revert DuplicateInput(inputIds[i]);
        }
        id = nextBatchId++;
        Batch storage batch = _batches[id];
        batch.id=id; batch.farmer=msg.sender; batch.inputIds=inputIds;
        batch.weightGrams=unit==Unit.Gram ? quantity : 0;
        batch.harvestTime=harvestTime; batch.metadataCID=metadataCID; batch.createdAt=uint64(block.timestamp);
        _products[id]=ProductDetails(category,unit,quantity,assurance,productionEvidenceCID);
        emit BatchRegistered(id,msg.sender,batch.createdAt);
        emit ProductRegistered(id,category,unit,quantity,assurance);
    }

    function assignPackager(uint256 batchId, address packager) external onlyRole(CERTIFIER_ROLE) {
        Batch storage b=_batch(batchId); Packing storage p=_packing[batchId];
        if (_products[batchId].assurance!=Assurance.Controlled || p.received || p.packed || p.cancelled) revert PackingLocked();
        if (msg.sender==b.farmer || packager==b.farmer || packager==msg.sender || packager==b.transporter || packager==b.retailer) revert NotIndependent();
        if (p.certifier!=address(0) && p.certifier!=msg.sender) revert WrongAssignee();
        _registered(packager); _checkRole(PACKAGER_ROLE,packager);
        p.certifier=msg.sender; p.packager=packager;
        emit PackagerAssigned(batchId,msg.sender,packager);
    }
    function receiveForPacking(uint256 batchId, uint256 quantity, string calldata evidenceCID) external onlyRole(PACKAGER_ROLE) {
        Batch storage b=_batch(batchId); _clear(batchId); Packing storage p=_packing[batchId];
        if (_reviews[b.latestReviewId].decision!=Decision.Approved || b.latestReviewId==0) revert ReviewNotApproved();
        if (p.packager!=msg.sender) revert WrongAssignee();
        if (p.received || p.packed) revert PackingLocked();
        if (quantity!=_products[batchId].quantity) revert InvalidQuantity();
        _reference(evidenceCID); p.received=true; p.reviewId=b.latestReviewId; p.facilityCID=evidenceCID;
        emit FacilityReceived(batchId,msg.sender,evidenceCID);
    }
    function sealBatch(uint256 batchId, uint256[] calldata quantities, string[] calldata seals, string calldata evidenceCID) external {
        Batch storage b=_batch(batchId); Packing storage p=_packing[batchId]; _clear(batchId);
        bool controlled=_products[batchId].assurance==Assurance.Controlled;
        _checkRole(controlled ? PACKAGER_ROLE : FARMER_ROLE,msg.sender);
        if (msg.sender!=(controlled ? p.packager : b.farmer)) revert WrongAssignee();
        if (controlled && !p.received) revert FacilityReceiptRequired();
        if (p.packed || b.custody!=Custody.Registered) revert PackingLocked();
        if (controlled) {
            if (b.latestReviewId==0 || _reviews[b.latestReviewId].decision!=Decision.Approved || p.reviewId!=b.latestReviewId) revert ReviewNotApproved();
        } else if (!isCertificateValid(b.currentCertificateId)) revert InvalidCertificate();
        if (quantities.length==0 || quantities.length>100 || quantities.length!=seals.length) revert PackageMismatch();
        _reference(evidenceCID); uint256 sum;
        for(uint256 i;i<quantities.length;++i) {
            if(quantities[i]==0) revert InvalidQuantity(); sum+=quantities[i];
            bytes memory text=bytes(seals[i]);
            if (text.length>64 || text.length==0) revert InvalidSeal();
            if(text.length>0) {
                for(uint256 j;j<text.length;++j) if(!((text[j]>=0x41&&text[j]<=0x5a)||(text[j]>=0x30&&text[j]<=0x39)||text[j]==0x2d)) revert InvalidSeal();
                bytes32 key=keccak256(text); if(_usedSeals[key]) revert DuplicateSeal(); _usedSeals[key]=true;
            }
            uint256 packageId=nextPackageId++;
            _packages[batchId].push(Package(packageId,quantities[i],seals[i]));
            PackageJourney storage journey=_journeys[packageId];journey.id=packageId;journey.batchId=batchId;journey.quantity=quantities[i];journey.seal=seals[i];
            _sealIds[keccak256(bytes(seals[i]))]=packageId;
        }
        if(sum!=_products[batchId].quantity) revert InvalidQuantity();
        p.packedBy=msg.sender; p.packed=true; p.reviewId=b.latestReviewId; p.evidenceCID=evidenceCID;
        emit BatchPacked(batchId,msg.sender,quantities.length,evidenceCID);
    }
    function releasePacking(uint256 batchId) external {
        Batch storage b=_batch(batchId); Packing storage p=_packing[batchId]; _clear(batchId);
        _checkRole(_products[batchId].assurance==Assurance.Controlled ? PACKAGER_ROLE : FARMER_ROLE,msg.sender);
        if(msg.sender!=p.packedBy) revert WrongAssignee();
        if(!p.packed || p.released || p.reviewId!=b.latestReviewId) revert PackingIncomplete();
        if(!isCertificateValid(b.currentCertificateId)) revert InvalidCertificate();
        p.released=true; emit PackingReleased(batchId,msg.sender);
    }


    function getProduct(uint256 batchId) external view returns(ProductDetails memory) { _batch(batchId); return _products[batchId]; }
    function getPacking(uint256 batchId) external view returns(Packing memory) { _batch(batchId); return _packing[batchId]; }
    function getPackages(uint256 batchId) external view returns(Package[] memory) { _batch(batchId); return _packages[batchId]; }
    function _clear(uint256 batchId) private view { if(_packing[batchId].onHold || _packing[batchId].cancelled) revert OnHold(); }
    function _matchPackages(uint256 batchId,uint256[] calldata ids,string[] calldata seals,uint256 quantity) private view {
        Package[] storage list=_packages[batchId];
        if(ids.length!=list.length || seals.length!=list.length || quantity!=_products[batchId].quantity) revert PackageMismatch();
        for(uint256 i;i<list.length;++i) if(ids[i]!=list[i].id || keccak256(bytes(seals[i]))!=keccak256(bytes(list[i].seal))) revert PackageMismatch();
    }

    mapping(address => Stakeholder) private _stakeholders;
    mapping(uint256 => InputRecord) private _inputs;
    mapping(uint256 => Batch) private _batches;
    mapping(uint256 => Review) private _reviews;
    mapping(uint256 => Certificate) private _certificates;
    mapping(uint256 => Receipt) private _receipts;
    uint256 public nextInputId = 1;
    uint256 public nextBatchId = 1;
    uint256 public nextReviewId = 1;
    uint256 public nextCertificateId = 1;

    error InvalidAddress();
    error InvalidRole(bytes32 role);
    error AlreadyRegistered(address wallet);
    error Unregistered(address wallet);
    error InvalidReference();
    error InvalidQuantity();
    error InvalidHarvest();
    error InvalidInputCount();
    error DuplicateInput(uint256 inputId);
    error RecordNotFound(uint256 id);
    error NotOwner();
    error WrongInputFarmer(uint256 inputId);
    error SelfCertification();
    error IncompleteReview();
    error NonCompliantInput(uint256 inputId);
    error ReviewNotApproved();
    error NotReviewAuthor();
    error InvalidExpiry();
    error NotIssuer();
    error AlreadyRevoked();
    error WrongCustody(Custody expected, Custody actual);
    error WrongAssignee();
    error MissingAssignment();
    error InvalidCertificate();
    error InvalidConditions();

    event StakeholderRegistered(address indexed wallet, bytes32 indexed role, address indexed administrator, string profileCID);
    event StakeholderProfileUpdated(address indexed wallet, address indexed administrator, string profileCID);
    event InputRecorded(uint256 indexed inputId, address indexed supplier, address indexed farmer);
    event BatchRegistered(uint256 indexed batchId, address indexed farmer, uint64 createdAt);
    event LogisticsAssigned(uint256 indexed batchId, address indexed transporter, address indexed retailer);
    event BatchReviewed(uint256 indexed batchId, uint256 indexed reviewId, address indexed certifier, Decision decision);
    event CertificateIssued(uint256 indexed batchId, uint256 indexed certificateId, address indexed issuer, uint256 reviewId);
    event CertificateRevoked(uint256 indexed batchId, uint256 indexed certificateId, address indexed issuer, string reasonCID);
    event CheckpointRecorded(uint256 indexed batchId, uint256 indexed sequence, address indexed transporter,
        Custody custody, int16 temperatureCentiC, uint16 humidityBasisPoints, string locationCID, uint64 recordedAt);
    event ReceiptConfirmed(uint256 indexed batchId, address indexed retailer, string outletCID, uint64 receivedAt);

    address private sourceRegistry;
    uint256 public importLimit;
    event InputComplianceUpdated(uint256 indexed inputId, address indexed supplier, Compliance compliance, string evidenceCID);
    event InputImported(uint256 indexed inputId, address indexed supplier, address indexed farmer);
    function importNextInput() external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (nextInputId >= importLimit) revert InvalidQuantity();
        uint256 id=nextInputId++;
        InputRecord memory r=AgriChainRegistryV5(sourceRegistry).getInput(id);
        _inputs[id]=r;
        emit InputImported(id,r.supplier,r.farmer);
    }
    function updateInputCompliance(uint256 id, Compliance compliance, string calldata evidenceCID) external onlyRole(SUPPLIER_ROLE) {
        InputRecord storage r=_inputs[id];
        if(r.id==0) revert RecordNotFound(id);
        if(r.supplier!=msg.sender) revert WrongAssignee();
        if(r.compliance!=Compliance.Pending || compliance==Compliance.Pending) revert PackingLocked();
        _reference(evidenceCID);r.compliance=compliance;
        emit InputComplianceUpdated(id,msg.sender,compliance,evidenceCID);
    }
    constructor(address initialAdmin, uint48 adminTransferDelay, address source)
        AccessControlDefaultAdminRules(adminTransferDelay, initialAdmin) { sourceRegistry=source; importLimit=source==address(0)?1:AgriChainRegistryV5(source).nextInputId(); }

    function registerStakeholder(address wallet, bytes32 role, string calldata profileCID)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (wallet == address(0)) revert InvalidAddress();
        _operationalRole(role);
        _reference(profileCID);
        if (_stakeholders[wallet].exists) revert AlreadyRegistered(wallet);
        _stakeholders[wallet] = Stakeholder(profileCID, uint64(block.timestamp), true);
        _grantRole(role, wallet);
        emit StakeholderRegistered(wallet, role, msg.sender, profileCID);
    }

    /// @dev Closes the inherited grantRole path to unregistered or unknown operational roles.
    /// Default admin transfers continue through AccessControlDefaultAdminRules.
    function grantRole(bytes32 role, address account) public override onlyRole(DEFAULT_ADMIN_ROLE) {
        _operationalRole(role);
        _registered(account);
        _grantRole(role, account);
    }

    function updateStakeholderProfile(address wallet, string calldata profileCID)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _registered(wallet);
        _reference(profileCID);
        _stakeholders[wallet].profileCID = profileCID;
        emit StakeholderProfileUpdated(wallet, msg.sender, profileCID);
    }

    function recordInput(address farmer, uint256 quantity, Unit unit, Compliance compliance, string calldata metadataCID)
        external onlyRole(SUPPLIER_ROLE) returns (uint256 id)
    {
        if(nextInputId < importLimit) revert PackingLocked();
        _registered(farmer);
        _checkRole(FARMER_ROLE, farmer);
        if (quantity == 0) revert InvalidQuantity();
        _reference(metadataCID);
        id = nextInputId++;
        _inputs[id] = InputRecord(id, msg.sender, farmer, quantity, unit, compliance, metadataCID, uint64(block.timestamp));
        emit InputRecorded(id, msg.sender, farmer);
    }




    function reviewProductBatch(uint256 batchId, Decision decision, bool originChecked, bool inputsChecked, bool productChecked, string calldata assessmentCID)
        external onlyRole(CERTIFIER_ROLE) returns (uint256 id)
    {
        Batch storage batch = _batch(batchId);
        if (batch.farmer == msg.sender) revert SelfCertification();
        Packing storage p = _packing[batchId];
        if (p.cancelled || p.released || p.packed) revert PackingLocked();
        if (_products[batchId].assurance == Assurance.Controlled && p.certifier != msg.sender) revert WrongAssignee();
        if (p.received) { p.received=false; p.reviewId=0; }
        if (decision == Decision.Approved && !productChecked) revert IncompleteReview();
        _reference(assessmentCID);
        if (decision == Decision.Approved) {
            if (!originChecked || !inputsChecked) revert IncompleteReview();
            for (uint256 i; i < batch.inputIds.length; ++i) {
                uint256 inputId = batch.inputIds[i];
                if (_inputs[inputId].compliance != Compliance.Compliant) revert NonCompliantInput(inputId);
            }
        }
        id = nextReviewId++;
        _reviews[id] = Review(id, batchId, msg.sender, decision, originChecked, inputsChecked, assessmentCID, uint64(block.timestamp));
        batch.latestReviewId = id;
        emit BatchReviewed(batchId, id, msg.sender, decision);
    }

    function issueCertificate(uint256 batchId, uint256 reviewId, CertificateType certificateType, string calldata evidenceCID, uint64 expiresAt)
        external onlyRole(CERTIFIER_ROLE) returns (uint256 id)
    {
        Batch storage batch = _batch(batchId);
        if (batch.farmer == msg.sender) revert SelfCertification();
        Review storage review = _review(reviewId);
        if (review.batchId != batchId || batch.latestReviewId != reviewId || review.decision != Decision.Approved) revert ReviewNotApproved();
        if (review.certifier != msg.sender) revert NotReviewAuthor();
        if (_products[batchId].assurance==Assurance.Controlled && (!_packing[batchId].packed || _packing[batchId].reviewId!=reviewId)) revert PackingIncomplete();
        if (expiresAt <= block.timestamp) revert InvalidExpiry();
        _reference(evidenceCID);
        id = nextCertificateId++;
        _certificates[id] = Certificate(id, batchId, reviewId, msg.sender, certificateType, evidenceCID, expiresAt,
            uint64(block.timestamp), false, "");
        batch.currentCertificateId = id;
        emit CertificateIssued(batchId, id, msg.sender, reviewId);
    }

    function revokeCertificate(uint256 certificateId, string calldata reasonCID) external onlyRole(CERTIFIER_ROLE) {
        Certificate storage certificate = _certificate(certificateId);
        if (certificate.issuer != msg.sender) revert NotIssuer();
        if (certificate.revoked) revert AlreadyRevoked();
        _reference(reasonCID);
        certificate.revoked = true;
        certificate.revocationReasonCID = reasonCID;
        emit CertificateRevoked(certificate.batchId, certificateId, msg.sender, reasonCID);
    }

    /// @notice True only for the selected certificate against the latest approved review.
    function isCertificateValid(uint256 certificateId) public view returns (bool) {
        Certificate storage certificate = _certificates[certificateId];
        if (certificate.id == 0 || certificate.revoked || certificate.expiresAt <= block.timestamp) return false;
        Batch storage batch = _batches[certificate.batchId];
        return batch.currentCertificateId == certificateId && batch.latestReviewId == certificate.reviewId
            && _reviews[certificate.reviewId].decision == Decision.Approved;
    }





    function getStakeholder(address wallet) external view returns (Stakeholder memory) { _registered(wallet); return _stakeholders[wallet]; }
    function getInput(uint256 id) external view returns (InputRecord memory) { return _input(id); }
    function getBatch(uint256 id) external view returns (Batch memory) { return _batch(id); }
    function getReview(uint256 id) external view returns (Review memory) { return _review(id); }
    function getCertificate(uint256 id) external view returns (Certificate memory) { return _certificate(id); }


    function _checkpoint(Batch storage batch, Custody next, Conditions calldata conditions, string calldata locationCID) private {
        if (conditions.temperatureCentiC < -5000 || conditions.temperatureCentiC > 8000 || conditions.humidityBasisPoints > 10000)
            revert InvalidConditions();
        _reference(locationCID);
        batch.custody = next;
        ++batch.checkpointCount;
        emit CheckpointRecorded(batch.id, batch.checkpointCount, msg.sender, next,
            conditions.temperatureCentiC, conditions.humidityBasisPoints, locationCID, uint64(block.timestamp));
    }
    function _operationalRole(bytes32 role) private pure {
        if (role != SUPPLIER_ROLE && role != FARMER_ROLE && role != CERTIFIER_ROLE && role != TRANSPORTER_ROLE && role != RETAILER_ROLE && role != PACKAGER_ROLE)
            revert InvalidRole(role);
    }
    function _registered(address wallet) private view {
        if (!_stakeholders[wallet].exists) revert Unregistered(wallet);
    }
    function _reference(string calldata cid) private pure {
        if (bytes(cid).length == 0 || bytes(cid).length > MAX_REFERENCE_BYTES) revert InvalidReference();
    }
    function _custody(Batch storage batch, Custody expected) private view {
        if (batch.custody != expected) revert WrongCustody(expected, batch.custody);
    }
    function _input(uint256 id) private view returns (InputRecord storage record) {
        record = _inputs[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _batch(uint256 id) private view returns (Batch storage record) {
        record = _batches[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _review(uint256 id) private view returns (Review storage record) {
        record = _reviews[id]; if (record.id == 0) revert RecordNotFound(id);
    }
    function _certificate(uint256 id) private view returns (Certificate storage record) {
        record = _certificates[id]; if (record.id == 0) revert RecordNotFound(id);
    }

    error UsePackageWorkflow();
    struct PackageJourney {
        uint256 id; uint256 batchId; uint256 quantity; string seal;
        address transporter; address retailer; Custody custody;
        bool onHold; bool cancelled; uint256 checkpointCount;
        string issueCID; string resolutionCID;
    }
    mapping(uint256=>PackageJourney) private _journeys;
    mapping(bytes32=>uint256) private _sealIds;
    event PackageAssigned(uint256 indexed packageId,uint256 indexed batchId,address transporter,address retailer);
    event PackageCheckpoint(uint256 indexed packageId,uint256 indexed batchId,address indexed transporter,Custody custody,int16 temperatureCentiC,uint16 humidityBasisPoints,string locationCID,uint64 recordedAt);
    event PackageReceived(uint256 indexed packageId,uint256 indexed batchId,address indexed retailer,string outletCID,uint64 receivedAt);
    event PackageHeld(uint256 indexed packageId,uint256 indexed batchId,address indexed reporter,string evidenceCID);
    event PackageResolved(uint256 indexed packageId,uint256 indexed batchId,address indexed certifier,bool cancelled,string evidenceCID);
    function getPackageJourney(uint256 id) external view returns(PackageJourney memory){return _journey(id);}
    function findPackageBySeal(string calldata seal) external view returns(uint256){return _sealIds[keccak256(bytes(seal))];}
    function isPackageValid(uint256 id) external view returns(bool){
        PackageJourney storage j=_journeys[id];if(j.id==0)return false;
        Packing storage p=_packing[j.batchId];
        return !j.onHold&&!j.cancelled&&!p.onHold&&!p.cancelled&&isCertificateValid(_batches[j.batchId].currentCertificateId);
    }
    function assignPackage(uint256 id,address transporter,address retailer) external onlyRole(FARMER_ROLE){
        PackageJourney storage j=_journey(id);Batch storage b=_batch(j.batchId);_packageClear(j);
        if(b.farmer!=msg.sender)revert NotOwner();
        if(j.custody!=Custody.Registered)revert PackingLocked();
        _registered(transporter);_registered(retailer);_checkRole(TRANSPORTER_ROLE,transporter);_checkRole(RETAILER_ROLE,retailer);
        Packing storage p=_packing[j.batchId];
        if(transporter==retailer||transporter==p.packager||retailer==p.packager)revert NotIndependent();
        j.transporter=transporter;j.retailer=retailer;emit PackageAssigned(id,j.batchId,transporter,retailer);
    }
    function collectPackage(uint256 id,string calldata seal,uint256 quantity,Conditions calldata conditions,string calldata locationCID) external onlyRole(TRANSPORTER_ROLE){
        PackageJourney storage j=_journey(id);_packageClear(j);
        if(j.transporter!=msg.sender)revert WrongAssignee();
        if(j.custody!=Custody.Registered)revert WrongCustody(Custody.Registered,j.custody);
        _checkRole(RETAILER_ROLE,j.retailer);
        Packing storage p=_packing[j.batchId];Batch storage b=_batches[j.batchId];
        if(!p.released||p.reviewId!=b.latestReviewId)revert PackingIncomplete();
        if(!isCertificateValid(b.currentCertificateId))revert InvalidCertificate();
        _matchPackage(j,seal,quantity);_packageCheckpoint(j,Custody.InTransit,conditions,locationCID);
    }
    function checkpointPackage(uint256 id,Conditions calldata conditions,string calldata locationCID) external onlyRole(TRANSPORTER_ROLE){
        PackageJourney storage j=_journey(id);_packageClear(j);
        if(j.transporter!=msg.sender)revert WrongAssignee();
        if(j.custody!=Custody.InTransit)revert WrongCustody(Custody.InTransit,j.custody);
        _packageCheckpoint(j,Custody.InTransit,conditions,locationCID);
    }
    function deliverPackage(uint256 id,Conditions calldata conditions,string calldata locationCID) external onlyRole(TRANSPORTER_ROLE){
        PackageJourney storage j=_journey(id);_packageClear(j);
        if(j.transporter!=msg.sender)revert WrongAssignee();
        if(j.custody!=Custody.InTransit)revert WrongCustody(Custody.InTransit,j.custody);
        // Keep physical delivery facts even when a certificate has since expired or been revoked.
        _packageCheckpoint(j,Custody.Delivered,conditions,locationCID);
    }
    function receivePackage(uint256 id,string calldata seal,uint256 quantity,string calldata outletCID) external onlyRole(RETAILER_ROLE){
        PackageJourney storage j=_journey(id);_packageClear(j);
        if(j.retailer!=msg.sender)revert WrongAssignee();
        if(j.custody!=Custody.Delivered)revert WrongCustody(Custody.Delivered,j.custody);
        _matchPackage(j,seal,quantity);_reference(outletCID);j.custody=Custody.Received;
        emit PackageReceived(id,j.batchId,msg.sender,outletCID,uint64(block.timestamp));
    }
    function reportPackageIssue(uint256 id,string calldata evidenceCID) external {
        PackageJourney storage j=_journey(id);Batch storage b=_batches[j.batchId];Packing storage p=_packing[j.batchId];
        bool allowed=(msg.sender==b.farmer&&hasRole(FARMER_ROLE,msg.sender))||(msg.sender==p.packager&&hasRole(PACKAGER_ROLE,msg.sender))||(msg.sender==j.transporter&&hasRole(TRANSPORTER_ROLE,msg.sender))||(msg.sender==j.retailer&&hasRole(RETAILER_ROLE,msg.sender))||(msg.sender==_reviews[b.latestReviewId].certifier&&hasRole(CERTIFIER_ROLE,msg.sender));
        if(!allowed)revert WrongAssignee();if(j.cancelled)revert PackingLocked();_reference(evidenceCID);
        j.onHold=true;j.issueCID=evidenceCID;emit PackageHeld(id,j.batchId,msg.sender,evidenceCID);
    }
    function resolvePackageIssue(uint256 id,bool cancelPackage,string calldata evidenceCID) external onlyRole(CERTIFIER_ROLE){
        PackageJourney storage j=_journey(id);Batch storage b=_batches[j.batchId];
        if(msg.sender==b.farmer||msg.sender!=_reviews[b.latestReviewId].certifier)revert WrongAssignee();
        if(!j.onHold||j.cancelled)revert PackingLocked();_reference(evidenceCID);
        j.onHold=false;j.cancelled=cancelPackage;j.resolutionCID=evidenceCID;emit PackageResolved(id,j.batchId,msg.sender,cancelPackage,evidenceCID);
    }
    function _journey(uint256 id) private view returns(PackageJourney storage j){j=_journeys[id];if(j.id==0)revert RecordNotFound(id);}
    function _packageClear(PackageJourney storage j) private view {_clear(j.batchId);if(j.onHold||j.cancelled)revert OnHold();}
    function _matchPackage(PackageJourney storage j,string calldata seal,uint256 quantity) private view {if(keccak256(bytes(j.seal))!=keccak256(bytes(seal))||quantity!=j.quantity)revert PackageMismatch();}
    function _packageCheckpoint(PackageJourney storage j,Custody next,Conditions calldata conditions,string calldata locationCID) private {
        if(conditions.temperatureCentiC < -5000||conditions.temperatureCentiC>8000||conditions.humidityBasisPoints>10000)revert InvalidConditions();
        _reference(locationCID);j.custody=next;++j.checkpointCount;
        emit PackageCheckpoint(j.id,j.batchId,msg.sender,next,conditions.temperatureCentiC,conditions.humidityBasisPoints,locationCID,uint64(block.timestamp));
    }
}
